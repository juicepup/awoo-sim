// Phase 0 Security Test Specification for AWOO Firestore Rules
// Verified against the invariants in security_spec.md.

export const DIRTY_DOZEN_CASES = [
  { name: 'Shadow field injection on /users', path: '/users/u1', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'UID spoofing on /users/victim', path: '/users/victim', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII read on /users/victim/private/info', path: '/users/victim/private/info', op: 'get', expect: 'PERMISSION_DENIED' },
  { name: 'Client timestamp spoofing on /ladder_entries', path: '/ladder_entries/u1', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Oversized document ID poisoning on /stud_market', path: '/stud_market/' + 'a'.repeat(150), op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Stud listing ownerUid hijack', path: '/stud_market/s1', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Terminal claimed stud listing reopen', path: '/stud_market/s1_claimed', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Stud claim claimedByUid spoof', path: '/stud_market/s1', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Mutations array overflow (> 6)', path: '/stud_market/s2', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Invalid ladder score out of bounds', path: '/ladder_entries/u1', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Oversized pack save payload (> 250KB)', path: '/pack_saves/u1', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Blanket list scraping on /users', path: '/users', op: 'list', expect: 'PERMISSION_DENIED' },
  { name: 'Territory claim overwrite / hijack on /world_territories/S_1_1', path: '/world_territories/S_1_1', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Phantom sector event on /territory_events/e1', path: '/territory_events/e1', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Oversized alliedUids / giftAmount tamper', path: '/world_territories/S_1_1', op: 'update', expect: 'PERMISSION_DENIED' },
  { name: 'Taken username hijack on /usernames/moonrunner', path: '/usernames/moonrunner', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Reserved system handle claim /usernames/admin', path: '/usernames/admin', op: 'create', expect: 'PERMISSION_DENIED' },
  { name: 'Arbitrary external URL avatar injection on /users', path: '/users/u1', op: 'update', expect: 'PERMISSION_DENIED' }
];
