import { Link } from 'react-router-dom';

export default function Footer() {
  return (
    <footer className="foot">
      <div className="foot__in">
        <span className="mono">skillxchange</span>
        <div className="flex items-center gap-6">
          <Link to="/search" className="mono hover:text-accent">find a skill</Link>
          <Link to="/profile" className="mono hover:text-accent">teach</Link>
        </div>
      </div>
    </footer>
  );
}
