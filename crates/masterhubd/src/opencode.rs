//! Two independent laptop TUI connections; targets include their connection generation.
use std::collections::{BTreeMap, HashSet};
use masterhub_core::ipc::{OpenCodeScope as Scope, OpenCodeSession, OpenCodeState};
use masterhub_core::render::LiveData;
use masterhub_proto::Rgb;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Target(pub u64, pub String);

type Key = (Scope, String);
#[derive(Default)]
struct Engine {
    owner: Option<u64>,
    rows: Vec<OpenCodeSession>,
    recent: Vec<(u64, String, String)>, // visit time, ID, last title (also when offline)
    pending: Option<String>,
}

#[derive(Default)]
pub struct Sessions {
    engines: BTreeMap<Scope, Engine>,
    pub offset: usize,
    browse: Option<Key>,
    attention: Vec<Key>,
    manual: bool,
}

impl Sessions {
    #[cfg(test)]
    pub fn replace(&mut self, owner: u64, rows: Vec<OpenCodeSession>) -> anyhow::Result<(bool, Option<String>)> {
        self.snapshot(Scope::Local, owner, rows, vec![], vec![])
    }

    pub fn snapshot(&mut self, scope: Scope, owner: u64, rows: Vec<OpenCodeSession>, recent: Vec<String>, visited: Vec<u64>) -> anyhow::Result<(bool, Option<String>)> {
        anyhow::ensure!(!self.engines.iter().any(|(&s,e)| s != scope && e.owner == Some(owner)), "scope changed on existing connection");
        let engine = self.engines.entry(scope).or_default();
        anyhow::ensure!(engine.owner.is_none_or(|x| x == owner), "another TUI owns this engine");
        let mut ids = std::collections::HashSet::new();
        anyhow::ensure!(rows.len() <= 1024 && rows.iter().all(|r| !r.id.is_empty() && r.id.len() <= 256 && r.name.len() <= 512 && ids.insert(&r.id)), "invalid OpenCode session list");
        let mut unique = std::collections::HashSet::new();
        anyhow::ensure!(recent.len() <= 5 && recent.iter().all(|id| ids.contains(id) && unique.insert(id)), "invalid recent session list");
        anyhow::ensure!(visited.len() == recent.len(), "missing visit timestamps");
        let mut history = engine.recent.clone();
        history.retain(|(_, id, _)| ids.contains(id));
        for (id, at) in recent.into_iter().zip(visited) {
            history.retain(|(_, old, _)| *old != id);
            history.push((at, id, String::new()));
        }
        history.sort_by_key(|v| std::cmp::Reverse(v.0));
        history.truncate(5);
        for (_, id, name) in &mut history { name.clone_from(&rows.iter().find(|r| r.id == *id).unwrap().name); }
        let changed = engine.owner.is_none() || rows != engine.rows || history != engine.recent;
        let pending = engine.pending.take();
        let activate = pending.filter(|id| {
            let found = ids.contains(id);
            if !found { log::info!("oc_select stage=drop reason=removed scope={scope:?} owner={owner}"); }
            found
        });
        engine.recent = history;
        engine.owner = Some(owner);
        engine.rows = rows;
        if changed { self.reconcile(); }
        Ok((changed, activate))
    }

    fn online(&self) -> impl Iterator<Item = (Scope, &OpenCodeSession)> {
        self.engines.iter().flat_map(|(&scope,e)| e.rows.iter().map(move |r| (scope,r)))
    }

    fn reconcile(&mut self) {
        let waiting: Vec<_> = self.online().filter(|(_,r)| r.state == OpenCodeState::Attention).map(|(s,r)| (s,r.id.clone())).collect();
        let live: HashSet<_> = waiting.iter().collect();
        self.attention.retain(|k| live.contains(k));
        let queued: HashSet<_> = self.attention.iter().cloned().collect();
        self.attention.extend(waiting.into_iter().filter(|k| !queued.contains(k)));
        if self.attention.is_empty() { self.manual = false; }
        if !self.online().any(|(s,r)| self.browse.as_ref().is_some_and(|k| k.0 == s && k.1 == r.id)) {
            let first = self.online().next().map(|(s,r)| (s,r.id.clone()));
            self.browse = first;
        }
    }

    pub fn disconnect(&mut self, owner: u64) -> bool {
        let Some(e) = self.engines.values_mut().find(|e| e.owner == Some(owner)) else { return false; };
        e.owner = None;
        if e.pending.take().is_some() { log::info!("oc_select stage=drop reason=disconnect owner={owner}"); }
        e.rows.clear();
        self.reconcile();
        true
    }

    pub fn press(&mut self, target: &Target) {
        if let Some((scope,e)) = self.engines.iter_mut().find(|(_,e)| e.owner == Some(target.0)) && e.rows.iter().any(|r| r.id == target.1) {
            log::info!("oc_select stage=enqueue scope={scope:?} owner={} replaced={}",target.0,e.pending.is_some());
            e.pending = Some(target.1.clone());
        } else {
            log::info!("oc_select stage=drop reason=stale_frame owner={}",target.0);
        }
    }

    pub fn page(&mut self, slots: usize, next: bool) {
        let total = self.online().count();
        let start = crate::controller::page_start(self.offset, total, slots);
        self.offset = if next { crate::controller::page_start(start + slots, total, slots) } else { start.saturating_sub(slots) };
    }

    pub fn face(&self, slot: u8, slots: usize) -> (LiveData, Option<Target>) {
        let index = crate::controller::page_start(self.offset, self.online().count(), slots) + usize::from(slot);
        self.render(self.online().nth(index))
    }

    fn dial_id(&self) -> Option<&Key> {
        if !self.manual && let Some(id) = self.attention.first() { return Some(id); }
        self.browse.as_ref()
    }

    pub fn turn(&mut self, next: bool) {
        let Some(i) = self.online().position(|(s,r)| self.dial_id().is_some_and(|k| k.0 == s && k.1 == r.id)) else { return; };
        let i = if next { (i + 1).min(self.online().count() - 1) } else { i.saturating_sub(1) };
        self.manual = !self.attention.is_empty();
        let key = self.online().nth(i).map(|(s,r)| (s,r.id.clone()));
        self.browse = key;
    }

    pub fn dial(&self) -> (LiveData, Option<Target>) {
        let row = self.online().find(|(s,r)| self.dial_id().is_some_and(|k| k.0 == *s && k.1 == r.id));
        if let Some((scope,r)) = row && r.state == OpenCodeState::Attention {
            return (LiveData::OpenCodeReviewDial { name: Self::name(scope, &r.name) }, self.engines[&scope].owner.map(|o| Target(o,r.id.clone())));
        }
        self.render(row)
    }

    pub fn recent(&self, slot: u8) -> (LiveData, Option<Target>) {
        if slot >= 5 { return self.render(None); }
        let mut visits: Vec<_> = self.engines.iter().flat_map(|(&s,e)| e.recent.iter().map(move |v| (s,e,v))).collect();
        visits.sort_by_key(|(_,_,v)| std::cmp::Reverse(v.0));
        let Some(&(scope,e,(_,id,name))) = visits.get(usize::from(slot)) else { return self.render(None); };
        if e.owner.is_none() {
            return (LiveData::OpenCode { name: Self::name(scope,name), state: "Offline".into(), color: Rgb::new(136,136,136) }, None);
        }
        self.render(e.rows.iter().find(|r| &r.id == id).map(|r| (scope,r)))
    }

    fn name(scope: Scope, title: &str) -> String {
        format!("{} · {title}", if scope == Scope::Local { "L" } else { "R" })
    }

    fn render(&self, row: Option<(Scope,&OpenCodeSession)>) -> (LiveData, Option<Target>) {
        let (state, color) = match row.map(|(_,r)| r.state) {
            Some(OpenCodeState::Working) => ("Working", 0x4599ff),
            Some(OpenCodeState::Attention) => ("Needs review", 0xffaa22),
            Some(OpenCodeState::Ready) => ("Done", 0x50bb77),
            Some(OpenCodeState::Failed) => ("Failed", 0xee5544),
            Some(OpenCodeState::Interrupted) => ("Interrupted", 0xcc7755),
            Some(OpenCodeState::Idle) => ("Idle", 0x888888),
            None if self.engines.values().all(|e| e.owner.is_none()) => ("TUI offline", 0x888888),
            None => ("Empty slot", 0x666666),
        };
        let live = LiveData::OpenCode {
            name: row.map_or_else(|| "OpenCode".into(), |(s,r)| Self::name(s,&r.name)),
            state: state.into(),
            color: Rgb::new((color >> 16) as u8, (color >> 8) as u8, color as u8),
        };
        (live, row.and_then(|(s,r)| self.engines[&s].owner.map(|o| Target(o,r.id.clone()))))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attention_queues_restores_and_manual_turn_overrides_until_clear() {
        let mut s = Sessions::default();
        let update = |s: &mut Sessions, pending: &str| {
            let rows = ["a", "b", "c", "d"].map(|id| OpenCodeSession {
                id: id.into(), name: id.into(), state: if pending.contains(id) { OpenCodeState::Attention } else { OpenCodeState::Idle },
            });
            assert!(s.snapshot(Scope::Local, 7, rows.to_vec(), vec!["d".into(), "b".into()], vec![2,1]).unwrap().1.is_none());
        };
        let dial = |s: &Sessions| s.dial().1.unwrap().1;
        update(&mut s, ""); s.turn(true);
        assert_eq!(dial(&s), "b");
        update(&mut s, "c"); update(&mut s, "ac"); assert_eq!(dial(&s), "c");
        update(&mut s, "a"); assert_eq!(dial(&s), "a");
        update(&mut s, ""); assert_eq!(dial(&s), "b");
        update(&mut s, "c"); s.turn(true); assert_eq!(dial(&s), "d");
        update(&mut s, "ac"); update(&mut s, "a"); assert_eq!(dial(&s), "d");
        update(&mut s, ""); update(&mut s, "a"); assert_eq!(dial(&s), "a");
        assert_eq!(s.recent(0).1.unwrap().1, "d"); assert!(s.recent(2).1.is_none());
        let displayed = s.recent(0).1.unwrap();
        let rows = s.engines[&Scope::Local].rows.clone();
        assert!(s.snapshot(Scope::Local, 7, rows.clone(), vec!["b".into(), "b".into()], vec![4,3]).is_err());
        s.snapshot(Scope::Local, 7, rows.clone(), vec!["b".into()], vec![3]).unwrap(); s.press(&displayed);
        assert_eq!(s.replace(7, rows.clone()).unwrap().1.as_deref(), Some("d"));
        assert!(s.disconnect(7)); s.replace(8, rows).unwrap(); s.press(&displayed);
        assert_eq!(s.recent(0).1, Some(Target(8, "b".into())));
        assert!(s.engines[&Scope::Local].pending.is_none());
    }

    #[test]
    fn optional_remote_never_steals_local_actions_or_replays_offline_presses() {
        let mut s = Sessions::default();
        let update = |s: &mut Sessions, scope, owner, at, state| {
            let row = OpenCodeSession {id:"same".into(), name:"Duplicate".into(), state};
            s.snapshot(scope, owner, vec![row], vec!["same".into()], vec![at]).unwrap().1
        };
        let idle = OpenCodeState::Idle;
        update(&mut s, Scope::Local, 11, 42, idle);
        update(&mut s, Scope::Remote, 12, 50, OpenCodeState::Attention);
        let remote = Target(12,"same".into()); let local = Target(11,"same".into());
        assert_eq!(s.dial().1, Some(remote.clone()));
        assert_eq!(s.recent(0).1, Some(remote.clone()));
        assert_eq!(s.recent(1).1, Some(local.clone()));
        s.press(&remote);
        assert_eq!(update(&mut s, Scope::Local, 11, 42, idle), None);
        assert!(s.disconnect(12));
        assert!(matches!(s.recent(0), (LiveData::OpenCode {state,..}, None) if state == "Offline"));
        assert_eq!(s.dial().1, Some(local.clone()));
        s.press(&remote); s.press(&local);
        assert_eq!(update(&mut s, Scope::Local, 11, 42, idle).as_deref(), Some("same"));
        assert_eq!(update(&mut s, Scope::Remote, 13, 50, idle), None);
        assert_eq!(s.recent(0).1, Some(Target(13,"same".into())));
        s.press(&remote);
        assert_eq!(update(&mut s, Scope::Remote, 13, 50, idle), None);
        assert_eq!(s.dial().1, Some(local));
        assert!(!s.disconnect(12));
    }

    #[test]
    fn a_press_follows_the_frame_not_the_new_slot_or_connection() {
        let row = |id: &str| OpenCodeSession { id: id.into(), name: "Same title".into(), state: OpenCodeState::Idle };
        let mut sessions = Sessions::default();
        sessions.replace(1, vec![row("a"), row("b")]).unwrap();
        sessions.page(1, true);
        let displayed = sessions.face(0, 1).1.unwrap();
        assert_eq!(displayed.1, "b");
        let reversed = vec![row("b"), row("a")];
        sessions.replace(1, reversed.clone()).unwrap();
        sessions.press(&displayed);
        assert!(sessions.replace(2, vec![]).is_err());
        assert!(!sessions.disconnect(2));
        assert_eq!(sessions.replace(1, reversed).unwrap().1.as_deref(), Some("b"));
        sessions.press(&displayed);
        assert_eq!(sessions.replace(1, vec![row("a")]).unwrap().1, None);
        assert!(sessions.disconnect(1));
        assert!(sessions.face(0, 1).1.is_none());
        sessions.replace(2, vec![row("b")]).unwrap();
        sessions.press(&displayed);
        assert_eq!(sessions.replace(2, vec![row("b")]).unwrap().1, None);
    }
}
