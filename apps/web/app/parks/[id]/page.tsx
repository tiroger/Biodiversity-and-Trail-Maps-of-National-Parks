import "./park.css";

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";

import { Icon, tint } from "@/components/Icon";
import { Months, MonthsKey } from "@/components/Months";
import { ParkMap } from "@/components/ParkMap";
import { ParkMarks } from "@/components/ParkMarks";
import { PhotoButton } from "@/components/PhotoViewer";
import { ThingsToDo } from "@/components/ThingsToDo";
import { allParks, onePark } from "@/lib/facts";
import { area, dayName, npsCredit, npsPhoto, npsShot, shortName, stateNames, webLink } from "@/lib/format";
import { parkShape } from "@/lib/layouts";
import { groupOf } from "@/lib/life-names";

type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => allParks().map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const park = onePark((await params).id);
  return park ? { title: shortName(park.name), description: park.summary ?? undefined } : {};
}

const YES_NO = { yes: "Yes", no: "No", unknown: "Not listed" };
const FIRST_ALERTS = 3;
const THIN = 0.12;

export default async function ParkPage({ params }: Props) {
  const park = onePark((await params).id);
  if (!park) notFound();
  const name = shortName(park.name);
  const [main, ...photos] = park.photos;
  const shots = park.photos.map(npsShot);
  const shape = parkShape(park.outline, 560, 420);
  // A thin or scattered park would show only slivers of its photo, so that photo is shown whole.
  const frame = shape && (!main || shape.fill > THIN) ? shape : null;
  const drawing = frame && (
    <svg viewBox="-6 -6 572 432" role="img" aria-label={`The shape of ${name}${main ? `, filled with a photo: ${main.alt}` : ""}`}>
      <defs><clipPath id="outline"><path d={frame.path} clipRule="evenodd" /></clipPath></defs>
      {/* The front page has already loaded the smaller one, so it is there while the photo travels. */}
      {main && [800, 1100].map((width) => <image key={width} href={npsPhoto(main.url, width)} width="560" height="420" preserveAspectRatio="xMidYMid slice" clipPath="url(#outline)" />)}
      <path className={main ? "edge" : "edge full"} d={frame.path} fillRule="evenodd" />
    </svg>
  );
  const site = webLink(park.profile?.url ?? null);
  const camps = park.campgrounds.flatMap((camp) => (camp.latitude !== null && camp.longitude !== null ? [{ id: camp.campground_id, name: camp.name, latitude: camp.latitude, longitude: camp.longitude }] : []));
  const alert = (entry: (typeof park.alerts)[number]) => {
    const link = webLink(entry.url);
    return <li key={entry.alert_id}><strong>{entry.category}: {entry.title}</strong><p>{entry.description} {link && <a href={link} target="_blank" rel="noreferrer">Read more</a>}</p></li>;
  };
  return (
    <article className="park">
      <header>
        <div>
          <h1 className="poster">{name}</h1>
          <p className="soft">{stateNames(park.states)}. {area(park.acres)}. A national park since {park.established_on.slice(0, 4)}.</p>
          {park.summary && <p className="lead">{park.summary}</p>}
          <ParkMarks parkId={park.id} />
        </div>
        {frame ? (
          <figure className="shape">
            {main ? <ViewTransition name={`park-photo-${park.id}`} share="travel" default="none"><PhotoButton shots={shots} first={0}>{drawing}</PhotoButton></ViewTransition> : drawing}
            <figcaption className="credit">The park&rsquo;s real shape{frame.trimmed && ", without its small far-off pieces"}. {main && `${main.alt.replace(/\.$/, "")}. ${npsCredit(main.credit)}`}</figcaption>
          </figure>
        ) : main && (
          <figure className="whole"><ViewTransition name={`park-photo-${park.id}`} share="travel" default="none"><PhotoButton shots={shots} first={0}><img src={npsPhoto(main.url, 1100)} alt={main.alt} /></PhotoButton></ViewTransition><figcaption className="credit">{npsCredit(main.credit)}</figcaption></figure>
        )}
      </header>

      {park.alerts.length > 0 && (
        <section className="alerts" aria-labelledby="alerts">
          <h2 id="alerts">Before you go</h2>
          <ul>{park.alerts.slice(0, FIRST_ALERTS).map(alert)}</ul>
          {park.alerts.length > FIRST_ALERTS && <details><summary>{park.alerts.length - FIRST_ALERTS} more notices</summary><ul>{park.alerts.slice(FIRST_ALERTS).map(alert)}</ul></details>}
          {park.nps_checked_on && <p className="soft">Checked on {dayName(park.nps_checked_on)}. {site && <a href={site} target="_blank" rel="noreferrer">See today&rsquo;s notices</a>}</p>}
        </section>
      )}

      {park.profile && (
        <section aria-labelledby="plan">
          <h2 id="plan">Plan your visit</h2>
          <dl className="plan">
            <div><dt>Getting in</dt><dd>
              {park.profile.vehicle_fee_usd !== null ? <p><strong>${park.profile.vehicle_fee_usd}</strong> for a car.</p> : <p>NPS lists no fee for a car. Check with the park.</p>}
              {park.fees.length > 0 && <details><summary>All fees</summary><ul>{park.fees.map((fee, i) => <li key={i}><strong>${fee.amount_usd}</strong> {fee.title}</li>)}</ul></details>}
            </dd></div>
            {park.profile.timed_entry !== "unknown" && <div><dt>Book a time</dt><dd><p>{park.profile.timed_entry === "whole_park" ? "You need a timed reservation to enter." : "You need a timed reservation for some places."}</p>{park.profile.timed_entry_note && <details><summary>Details</summary><p>{park.profile.timed_entry_note}</p></details>}</dd></div>}
            {park.profile.weather && <div><dt>Weather</dt><dd><p>{park.profile.weather}</p></dd></div>}
          </dl>
          {site && <p><a href={site} target="_blank" rel="noreferrer">{name} on nps.gov</a></p>}
        </section>
      )}

      <section aria-labelledby="camping">
        <h2 id="camping">{park.campgrounds.length ? "Camping" : "The map"}</h2>
        <ParkMap name={name} outline={park.outline} box={shape?.box ?? null} camps={camps} centre={[park.longitude, park.latitude]} />
        {park.campgrounds.length > 0 && <>
          <p className="soft">We worked out the open months from the closing dates each park lists. Check with the park before you book.</p>
          <MonthsKey />
          <ul className="camps">
            {park.campgrounds.map((camp) => {
              const book = webLink(camp.reservation_url);
              return (
                <li key={camp.campground_id}>
                  <h3>{camp.name}</h3>
                  <Months months={camp.months} />
                  <p className="facts">{camp.sites_total !== null ? `${camp.sites_total} site${camp.sites_total === 1 ? "" : "s"}. ` : ""}Drinking water: {YES_NO[camp.potable_water]}. Showers: {YES_NO[camp.showers]}.</p>
                  {camp.season_note && <details><summary>What the park says</summary><p>{camp.season_note}</p></details>}
                  {book && <a href={book} target="_blank" rel="noreferrer">Book {camp.name}</a>}
                </li>
              );
            })}
          </ul>
        </>}
        {!park.campgrounds.length && <p className="soft">NPS lists no campground here.</p>}
      </section>

      {park.things.length > 0 && <section aria-labelledby="things"><h2 id="things">Things to do</h2><ThingsToDo things={park.things} /></section>}

      <section aria-labelledby="life">
        <h2 id="life">What lives here</h2>
        {park.has_tree ? <>
          <ul className="wildlife">{park.wildlife.map(({ group, species }) => <li key={group} style={tint(groupOf(group).color)}><Icon name={group} /><strong>{species.toLocaleString("en-US")}</strong> {groupOf(group).name.toLowerCase()}</li>)}</ul>
          <Link className="button" href={`/life/${park.id}`}>Climb the tree of life</Link>
        </> : <p>{name} became a national park after our species lists were made, so we do not have its tree yet.</p>}
      </section>

      {photos.length > 0 && <section aria-labelledby="photos"><h2 id="photos">Photos</h2><ul className="photos">{photos.map((photo, i) => <li key={photo.url}><figure><PhotoButton shots={shots} first={i + 1}><img src={npsPhoto(photo.url, 800)} alt={photo.alt} loading="lazy" /></PhotoButton><figcaption>{photo.alt} <small className="credit">{npsCredit(photo.credit)}</small></figcaption></figure></li>)}</ul></section>}
      {park.profile?.description && <section aria-labelledby="about"><h2 id="about">About the park</h2><p className="about">{park.profile.description}</p></section>}
    </article>
  );
}
