import "./home.css";

import { type HomePark, ParkExplorer } from "@/components/ParkExplorer";
import { allParks } from "@/lib/facts";
import { AGE_RANGE, FRAME, parkLayouts, yearScale } from "@/lib/layouts";

/** Activities families ask about, by the names NPS uses. */
const ACTIVITIES = [
  ["Junior Ranger Program", "Junior Ranger program"], ["Wildlife Watching", "Watch wildlife"], ["Stargazing", "Look at the stars"], ["Swimming", "Swim"],
  ["Paddling", "Paddle"], ["Biking", "Ride bikes"], ["Scenic Driving", "Take a scenic drive"], ["Horse Trekking", "Ride horses"], ["Snowshoeing", "Snowshoe"], ["Climbing", "Climb"],
].map(([id, label]) => ({ id: id!, label: label! }));

export default function Home() {
  const parks = allParks();
  const { land, insets, layouts } = parkLayouts(parks);
  const known = new Set(ACTIVITIES.map((activity) => activity.id));
  const cards = parks.map((park, i): HomePark => ({
    id: park.id, name: park.name, states: park.states, acres: park.acres, established_on: park.established_on, summary: park.summary, photo: park.photo,
    camping: park.camping, activities: park.activities.filter((name) => known.has(name)), layout: layouts[i]!,
  }));
  const years = Array.from({ length: 8 }, (_, i) => 1880 + i * 20).filter((year) => year < AGE_RANGE[1]).map((year) => ({ year, x: Math.round(yearScale(year)) }));
  return (
    <>
      <h1 className="poster">Where shall we go?</h1>
      <ParkExplorer parks={cards} land={land} insets={insets} frame={FRAME} years={years} activities={ACTIVITIES} />
    </>
  );
}
