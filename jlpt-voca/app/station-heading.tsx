import type { ReactNode } from 'react';
import { RailIcon } from './rail-design';
import './station-workspaces.css';

/** Each destination has a color and station number; text carries the same information. */
export function StationHeading({ number, name, title, note, children }: {
  number: string; name: string; title: string; note?: string; children?: ReactNode;
}) {
  return <header className="view-intro station-heading">
    <div className="station-heading-copy">
      <span className="station-line"><i aria-hidden="true">{number}</i>{name}</span>
      <h1>{title}</h1>{note && <p>{note}</p>}
    </div>{children}
  </header>;
}

export function StationSign({ icon, children }: { icon: string; children: ReactNode }) {
  return <span className="station-sign"><RailIcon name={icon} />{children}</span>;
}
