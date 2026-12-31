import { FamilyRecord } from "../../src/family/records.ts";

/** An invented family whose home is set to central Denver. */
const everyone = ["m1", "m2", "m3", "m4"];
export const family: FamilyRecord[] = [
  { type: "settings", id: "settings", home: { latitude: 39.74, longitude: -104.99 } },
  { type: "member", id: "m1", nickname: "Maple", age_band: "adult", picture: "birds", read_aloud: false, login_id: "login-1" },
  { type: "member", id: "m2", nickname: "Cedar", age_band: "adult", picture: "plants", read_aloud: false, login_id: "login-2" },
  { type: "member", id: "m3", nickname: "Fern", age_band: "11_to_13", picture: "mammals", read_aloud: false, login_id: null },
  { type: "member", id: "m4", nickname: "Pip", age_band: "5_to_7", picture: "fish", read_aloud: true, login_id: null },
  { type: "visit", id: "v1", park_id: "zion", start_on: "2024-05-10", end_on: "2024-05-12", member_ids: ["m1", "m2", "m3"], trip_id: null, started_by: "person" },
  { type: "visit", id: "v2", park_id: "brca", start_on: "2025-06-01", end_on: "2025-06-03", member_ids: everyone, trip_id: null, started_by: "person" },
  { type: "visit", id: "v3", park_id: "yell", start_on: "2025-08-04", end_on: "2025-08-08", member_ids: everyone, trip_id: null, started_by: "person" },
  { type: "visit", id: "v4", park_id: "zion", start_on: "2026-04-03", end_on: "2026-04-05", member_ids: ["m1", "m4"], trip_id: null, started_by: "person" },
  { type: "camp_stay", id: "c1", visit_id: "v2", park_id: "brca", on: "2025-06-01", member_ids: everyone, nights: 2, campground_id: null, name: "Canyon camp", shelter: "tent" },
  { type: "camp_stay", id: "c2", visit_id: "v3", park_id: "yell", on: "2025-08-04", member_ids: everyone, nights: 4, campground_id: null, name: "Lake camp", shelter: "tent" },
  { type: "camp_stay", id: "c3", visit_id: "v4", park_id: "zion", on: "2026-04-03", member_ids: ["m1", "m4"], nights: 2, campground_id: null, name: "River camp", shelter: "tent" },
  { type: "hike", id: "h1", visit_id: "v1", park_id: "zion", on: "2024-05-11", member_ids: ["m1", "m2", "m3"], trail_id: null, name: "River walk", distance_miles: 2.2, elevation_gain_ft: 60 },
  { type: "hike", id: "h2", visit_id: "v2", park_id: "brca", on: "2025-06-02", member_ids: everyone, trail_id: null, name: "Garden loop", distance_miles: 2.9, elevation_gain_ft: 600 },
  { type: "hike", id: "h3", visit_id: "v3", park_id: "yell", on: "2025-08-06", member_ids: ["m1", "m3"], trail_id: null, name: "Geyser path", distance_miles: null, elevation_gain_ft: null },
  { type: "sighting", id: "s1", visit_id: "v3", park_id: "yell", on: "2025-08-05", member_ids: everyone, species_id: "bison-bison", label: "Bison" },
  { type: "sighting", id: "s2", visit_id: "v3", park_id: "yell", on: "2025-08-06", member_ids: ["m3"], species_id: null, label: "Small brown bird" },
  { type: "wishlist_item", id: "w1", park_id: "glac", member_id: "m3", note: null },
  { type: "wishlist_item", id: "w2", park_id: "grte", member_id: "m1", note: null },
  { type: "wishlist_item", id: "w3", park_id: "acad", member_id: "m2", note: null },
].map((record) => FamilyRecord.parse(record));
