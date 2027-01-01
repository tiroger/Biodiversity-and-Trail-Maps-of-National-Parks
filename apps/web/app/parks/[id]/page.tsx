import "./park.css";
import "../../stamps.css";

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";

import { Icon, tint } from "@/components/Icon";
import { LetGo } from "@/components/LetGo";
import { Months, MonthsKey } from "@/components/Months";
import { Notices } from "@/components/Notices";
import { ParkHero } from "@/components/ParkHero";
import { ParkMap } from "@/components/ParkMap";
import { ParkMarks } from "@/components/ParkMarks";
import { ParkPhotos } from "@/components/ParkPhotos";
import { ParkStamps } from "@/components/ParkStamps";
import { ThingsToDo } from "@/components/ThingsToDo";
import { Tone } from "@/components/Tone";
import { allParks, onePark } from "@/lib/facts";
import { area, dayName, photoCredit, parkShot, parkKind, shortName, stateNames, webLink } from "@/lib/format";
import { parkShape, stampShape, stampSlots } from "@/lib/layouts";
import { groupOf } from "@/lib/life-names";

type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => allParks().map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const park = onePark((await params).id);
  return park ? { title: shortName(park.name), description: park.summary ?? undefined } : {};
}

const YES_NO = { yes: "Yes", no: "No", unknown: "Not listed" };
const THIN = 0.12;

export default async function ParkPage({ params }: Props) {
  const park = onePark((await params).id);
  if (!park) notFound();
  const name = shortName(park.name);
  const [main, ...photos] = park.photos;
  const shots = park.photos.map(parkShot);
  const shape = parkShape(park.outline, 560, 420);
  // A thin or scattered park would show only slivers of its photo, so that photo stays whole.
  const closes = shape && shape.fill > THIN ? { path: shape.path, frame: shape.frame, heart: shape.heart, trimmed: shape.trimmed } : null;
  const site = webLink(park.profile?.url ?? null);
  const camps = park.campgrounds.flatMap((camp) => (camp.latitude !== null && camp.longitude !== null ? [{ id: camp.campground_id, name: camp.name, latitude: camp.latitude, longitude: camp.longitude }] : []));
  const intro = (
    <>
      <p className="when-where">{stateNames(park.states)}. {area(park.acres)}. A national park since {park.established_on.slice(0, 4)}.</p>
      {park.summary && <p className="lead">{park.summary}</p>}
      <ParkMarks parkId={park.id} />
    </>
  );
  return (
    <article className="park">
      <Tone color={park.color} />
      {main ? <ParkHero id={park.id} name={name} photo={{ ...main, credit: photoCredit(main.credit) }} shots={shots} shape={closes}>{intro}</ParkHero> : <header className="plain"><LetGo park={park.id} /><h1 className="title">{name}</h1>{intro}</header>}

      <Notices code={park.nps_code} notices={park.alerts} checkedOn={park.nps_checked_on} site={site} />

      {park.profile && (
        <section className="band" aria-labelledby="plan">
          <h2 id="plan">Plan your visit</h2>
          <div>
          <dl className="plan">
            <div><dt>Getting in</dt><dd>
              {park.profile.vehicle_fee_usd !== null ? <p><strong className="fee">${park.profile.vehicle_fee_usd}</strong> for a car.</p> : <p>NPS lists no fee for a car. Check with the park.</p>}
              {park.fees.length > 0 && <details><summary>All fees</summary><ul>{park.fees.map((fee, i) => <li key={i}><strong>${fee.amount_usd}</strong> {fee.title}</li>)}</ul></details>}
            </dd></div>
            {park.profile.timed_entry !== "unknown" && <div><dt>Book a time</dt><dd><p>{park.profile.timed_entry === "whole_park" ? "You need a timed reservation to enter." : "You need a timed reservation for some places."}</p>{park.profile.timed_entry_note && <details><summary>Details</summary><p>{park.profile.timed_entry_note}</p></details>}</dd></div>}
            {park.profile.weather && <div><dt>Weather</dt><dd><p>{park.profile.weather}</p></dd></div>}
          </dl>
          {site && <p><a href={site} target="_blank" rel="noreferrer">{name} on nps.gov</a></p>}
          {park.nps_checked_on && <p className="soft">Facts checked on {dayName(park.nps_checked_on)}.</p>}
          </div>
        </section>
      )}

      <section aria-labelledby="camping">
        <ParkMap name={name} outline={park.outline} box={shape?.box ?? null} camps={camps} centre={[park.longitude, park.latitude]} />
        <div className="band">
        <h2 id="camping">{park.campgrounds.length ? "Camping" : "The map"}</h2>
        <div>
        {park.campgrounds.length > 0 && <>
          <Link className="button" href={`/camp?park=${park.id}`}>Find a campsite</Link>
          <p className="soft">We worked out the open months from the closing dates each park lists. Check with the park before you book.</p>
          <MonthsKey />
          <ul className="camps">
            {park.campgrounds.map((camp) => {
              const book = webLink(camp.reservation_url);
              return (
                <li key={camp.campground_id}>
                  <h3>{camp.name}</h3>
                  <Months months={camp.months} />
                  <div>
                  <p className="facts">{camp.sites_total !== null ? `${camp.sites_total} site${camp.sites_total === 1 ? "" : "s"}. ` : ""}Drinking water: {YES_NO[camp.potable_water]}. Showers: {YES_NO[camp.showers]}.</p>
                  {camp.season_note && <details><summary>What the park says</summary><p>{camp.season_note}</p></details>}
                  {book && <a href={book} target="_blank" rel="noreferrer">Book {camp.name}</a>}
                  </div>
                </li>
              );
            })}
          </ul>
        </>}
        {!park.campgrounds.length && <p className="soft">NPS lists no campground here.</p>}
        </div>
        </div>
      </section>

      {park.stamp_places.length > 0 && (
        <section id="stamps" className="band paper" aria-labelledby="stamps-title">
          <h2 id="stamps-title">Passport stamps</h2>
          <ParkStamps park={{ id: park.id, name, kind: parkKind(park.name), shape: stampShape(park.outline), color: park.color }} places={park.stamp_places} slots={[stampSlots(park.stamp_places.length), stampSlots(park.stamp_places.length + 1)]}>
            {shape && <svg viewBox="0 0 560 420"><path d={shape.path} /></svg>}
          </ParkStamps>
        </section>
      )}

      {park.things.length > 0 && <section className="band" aria-labelledby="things"><h2 id="things">Things to do</h2><div><ThingsToDo things={park.things} /></div></section>}

      <section aria-labelledby="life">
        <div className="heading wide-heading"><h2 id="life">What lives here</h2>{park.has_tree && <Link className="button" href={`/life/${park.id}`}>Climb the tree of life</Link>}</div>
        {park.has_tree ? (
          <ul className="wildlife">{park.wildlife.map(({ group, species }) => <li key={group} style={{ ...tint(groupOf(group).color), "--n": species } as CSSProperties}><Icon name={group} /><strong>{species.toLocaleString("en-US")}</strong> {groupOf(group).name}</li>)}</ul>
        ) : <p className="indent">The National Park Service has not published a species list for {name}, so it has no tree.</p>}
      </section>

      {photos.length > 0 && <section aria-label="Photos"><ParkPhotos photos={photos} shots={shots} /></section>}
      {park.profile?.description && <section className="band" aria-labelledby="about"><h2 id="about">About the park</h2><p className="about">{park.profile.description}</p></section>}
    </article>
  );
}
