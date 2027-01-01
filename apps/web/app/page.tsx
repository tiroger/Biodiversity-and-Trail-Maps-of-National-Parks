import "./home.css";

import { type HomePark, ParkExplorer } from "@/components/ParkExplorer";
import { allParks } from "@/lib/facts";
import { parkLayouts } from "@/lib/layouts";
import { FRAME } from "@/lib/settle";

/** Activities families ask about, by the names NPS uses. */
const ACTIVITIES = [
  ["Junior Ranger Program", "Junior Ranger program"], ["Wildlife Watching", "Watch wildlife"], ["Stargazing", "Look at the stars"], ["Swimming", "Swim"],
  ["Paddling", "Paddle"], ["Biking", "Ride bikes"], ["Scenic Driving", "Take a scenic drive"], ["Horse Trekking", "Ride horses"], ["Snowshoeing", "Snowshoe"], ["Climbing", "Climb"],
].map(([id, label]) => ({ id: id!, label: label! }));

export default function Home() {
  const parks = allParks();
  const { lands, insets, layouts, decades } = parkLayouts(parks);
  const known = new Set(ACTIVITIES.map((activity) => activity.id));
  const cards = parks.map((park, i): HomePark => ({
    id: park.id, name: park.name, states: park.states, acres: park.acres, established_on: park.established_on, summary: park.summary, photo: park.photo, color: park.color,
    camping: park.camping, activities: park.activities.filter((name) => known.has(name)), layout: layouts[i]!,
  }));
  const first = (better: (a: HomePark, b: HomePark) => boolean) => cards.reduce((best, park) => (better(park, best) ? park : best)).id;
  const starts = [
    { label: "The biggest", id: first((a, b) => a.acres > b.acres) }, { label: "The smallest", id: first((a, b) => a.acres < b.acres) },
    { label: "The oldest", id: first((a, b) => a.established_on < b.established_on) }, { label: "The newest", id: first((a, b) => a.established_on > b.established_on) },
  ];
  return <ParkExplorer parks={cards} starts={starts} lands={lands} insets={insets} frame={FRAME} decades={decades} activities={ACTIVITIES} />;
}
