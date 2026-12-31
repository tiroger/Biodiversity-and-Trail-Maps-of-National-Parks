import Link from "next/link";

export default function NotFound() {
  return <div className="page"><h1 className="title">No trail here</h1><p className="lead">That page does not exist.</p><p><Link className="button" href="/">See all the parks</Link></p></div>;
}
