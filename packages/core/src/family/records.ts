import { z } from "zod";

import { AGE_BAND, LIFE_GROUPS } from "../vocab.ts";

/**
 * Family records, stored in DynamoDB and private to the family. Park, trail,
 * campground and species IDs are the ones in the park facts database.
 */
const id = z.string().min(1).max(80);
const day = z.iso.date();
const text = z.string().max(5000);
const memberIds = z.array(id).min(1);

export const FamilySettings = z.object({
  type: z.literal("settings"),
  id: z.literal("settings"),
  /** Used for distances. AI tools receive distances, never this position. */
  home: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).nullable(),
});

export const Member = z.object({
  type: z.literal("member"),
  id,
  /** The only name stored. No surname, birthday or email belongs here. */
  nickname: z.string().min(1).max(40),
  age_band: z.enum(AGE_BAND),
  /** A drawing, so a child who cannot read yet can find their own profile. */
  picture: z.enum(LIFE_GROUPS),
  read_aloud: z.boolean(),
  /** Cognito subject. Null for a child, who has a profile but no login. */
  login_id: z.string().nullable(),
});

export const Visit = z.object({
  type: z.literal("visit"),
  id,
  park_id: id,
  start_on: day,
  end_on: day,
  member_ids: memberIds,
  trip_id: id.nullable(),
  /** A visit started by a find goes when its last find is taken back. One a person added stays. */
  started_by: z.enum(["person", "find", "photo"]),
}).refine((visit) => visit.end_on >= visit.start_on, "A visit cannot end before it starts");

const duringVisit = { visit_id: id, park_id: id, on: day, member_ids: memberIds };

export const Hike = z.object({
  type: z.literal("hike"),
  id,
  ...duringVisit,
  trail_id: id.nullable(),
  name: z.string().min(1).max(200),
  distance_miles: z.number().positive().nullable(),
  elevation_gain_ft: z.number().nonnegative().nullable(),
});

export const CampStay = z.object({
  type: z.literal("camp_stay"),
  id,
  ...duringVisit,
  nights: z.int().positive().max(60),
  campground_id: id.nullable(),
  name: z.string().min(1).max(200),
  shelter: z.enum(["tent", "rv", "cabin", "backcountry"]),
});

export const Sighting = z.object({
  type: z.literal("sighting"),
  id,
  ...duringVisit,
  /** Null until someone matches the sighting to the species list. */
  species_id: id.nullable(),
  label: z.string().min(1).max(200),
});

/** A passport stamp: proof of standing at one of the park's stamping places that day. */
export const Stamp = z.object({
  type: z.literal("stamp"),
  id,
  ...duringVisit,
  /** From stamp_place. The label stays readable if NPS closes the place. */
  place_id: id,
  label: z.string().min(1).max(200),
});

/** The ID of a family photo. Its copies are files named after it, so nothing else may be in one. */
export const PhotoId = z.string().regex(/^[0-9a-f]{24}$/);
/**
 * A photo in the family's album. The picture is kept apart from the journal, in
 * copies without the place, the camera or anything else a photo file can say.
 */
export const Photo = z.object({
  type: z.literal("photo"),
  id: PhotoId,
  /** Null for a photo from outside the parks, such as a campground elsewhere. */
  park_id: id.nullable(),
  visit_id: id.nullable(),
  /** By the clock where it was taken. */
  taken_at: z.iso.datetime({ local: true }),
  width: z.int().positive(),
  height: z.int().positive(),
  /** Marked as a favourite where it came from, so it is the first choice for a cover. */
  favorite: z.boolean(),
  caption: z.string().max(300).nullable(),
});

/** The copies kept of each photo, smallest first. */
export const PICTURE_SIZES = ["tiny", "small", "large"] as const;
export type PictureSize = (typeof PICTURE_SIZES)[number];
/**
 * A photo whose copies are in the family's storage on AWS, whether or not it is
 * in the album. It is apart from `photo`, so what the album or Claude later says
 * about a photo never depends on where its copies are.
 */
export const PhotoCopy = Photo.pick({ id: true, park_id: true, taken_at: true, width: true, height: true, favorite: true }).extend({ type: z.literal("photo_copy") });
/** Someone did not want this photo here. Only its ID is kept, so it is never sent again. */
export const LeftOutPhoto = z.object({ type: z.literal("left_out_photo"), id: PhotoId });

export const JournalEntry = z.object({
  type: z.literal("journal_entry"),
  id,
  ...duringVisit,
  body: text,
});

export const STOP_KINDS = ["hike", "campground", "drive", "meal", "wildlife", "activity", "other"] as const;

export const TripPlan = z.object({
  title: z.string().min(1).max(120),
  start_on: day,
  end_on: day,
  days: z.array(z.object({
    on: day,
    park_id: id.nullable(),
    stops: z.array(z.object({
      kind: z.enum(STOP_KINDS),
      title: z.string().min(1).max(200),
      trail_id: id.nullable(),
      campground_id: id.nullable(),
      note: z.string().max(500).nullable(),
    })).max(12),
  })).min(1).max(30),
});
export type TripPlan = z.infer<typeof TripPlan>;

export const Trip = TripPlan.extend({ type: z.literal("trip"), id, member_ids: memberIds });

export const PackingItem = z.object({
  type: z.literal("packing_item"), id, trip_id: id, label: z.string().min(1).max(120),
  member_id: id.nullable(), packed: z.boolean(),
});

export const WishlistItem = z.object({
  type: z.literal("wishlist_item"), id, park_id: id, member_id: id, note: z.string().max(500).nullable(),
});

export const BadgeAward = z.object({
  type: z.literal("badge_award"), id, badge_id: id, member_id: id, awarded_on: day,
  /** The records that earned it, so an award can be explained and re-checked. */
  evidence_ids: z.array(id).min(1),
});

/** Anything Claude proposes. It changes nothing until an adult accepts it. */
export const AiDraft = z.object({
  type: z.literal("ai_draft"),
  id,
  kind: z.literal("trip"),
  content: TripPlan,
  model: z.string().min(1),
  source_ids: z.array(id),
  created_at: z.iso.datetime(),
  status: z.enum(["pending", "accepted", "rejected"]),
  reviewed_by: id.nullable(),
});

export const FamilyRecord = z.discriminatedUnion("type", [
  FamilySettings, Member, Visit, Hike, CampStay, Sighting, Stamp, Photo, PhotoCopy, LeftOutPhoto, JournalEntry,
  Trip, PackingItem, WishlistItem, BadgeAward, AiDraft,
]);
export type FamilyRecord = z.infer<typeof FamilyRecord>;
/** The records a browser keeps a copy of. The home position and Claude's drafts are not among them. */
export const SharedRecord = z.discriminatedUnion("type", [Member, Visit, Sighting, Stamp, WishlistItem, Photo]);
export const SHARED_TYPES = ["member", "visit", "sighting", "stamp", "wishlist_item", "photo"] as const;

export type RecordOf<T extends FamilyRecord["type"]> = Extract<FamilyRecord, { type: T }>;

/**
 * One DynamoDB partition per family: a single Query loads everything, and
 * a prefix loads one kind. Photos are the only kind expected to grow large.
 */
export function recordKey(familyId: string, record: Pick<FamilyRecord, "type" | "id">): { pk: string; sk: string } {
  return { pk: `FAMILY#${familyId}`, sk: `${record.type}#${record.id}` };
}

export function ofType<T extends FamilyRecord["type"]>(records: FamilyRecord[], type: T): RecordOf<T>[] {
  return records.filter((record): record is RecordOf<T> => record.type === type);
}

/** Turns an accepted draft into a trip. Only an adult can accept one. */
export function acceptDraft(records: FamilyRecord[], draftId: string, reviewerId: string, tripId: string): [RecordOf<"ai_draft">, RecordOf<"trip">] {
  const draft = ofType(records, "ai_draft").find((record) => record.id === draftId);
  if (!draft) throw new Error(`No draft ${draftId}`);
  if (draft.status !== "pending") throw new Error(`Draft ${draftId} is already ${draft.status}`);
  const members = ofType(records, "member");
  if (members.find((member) => member.id === reviewerId)?.age_band !== "adult") throw new Error("Only an adult can accept a draft");
  return [
    { ...draft, status: "accepted", reviewed_by: reviewerId },
    { ...draft.content, type: "trip", id: tripId, member_ids: members.map((member) => member.id) },
  ];
}
