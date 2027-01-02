import { Link } from 'react-router-dom';
import Badge from '../common/Badge';
import Button from '../common/Button';
import { formatDuration } from '../../utils/format';

export default function SkillCard({ skill, teacher, price, to, bookTo, onEdit, onDeactivate, onActivate }) {
  const basePaise = price?.basePrice ?? skill.basePrice ?? 0;
  const effectivePaise = price?.effectivePrice ?? basePaise;
  const isNewTeacher = Boolean(price?.isNewTeacher);
  const isBoosted = effectivePaise < basePaise;

  const baseRupees = Math.round(basePaise / 100);
  const effectiveRupees = Math.round(effectivePaise / 100);

  return (
    <div className="skillcard">
      <div>
        <b>
          {bookTo || to ? (
            <Link to={bookTo || to} className="hover:text-accent">{skill.name}</Link>
          ) : (
            skill.name
          )}
        </b>
        <span>
          {skill.category}
          {teacher?.name ? ` · ${teacher.name}` : ''}
        </span>
        {skill.description && (
          <p style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--muted)', marginTop: 8, maxWidth: '52ch' }}>
            {skill.description}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {isNewTeacher && <Badge variant="accent">new teacher</Badge>}
          <Badge>{skill.level}</Badge>
          {!teacher && (
            <Badge variant={skill.isActive ? 'accent' : 'muted'}>
              {skill.isActive ? 'active' : 'inactive'}
            </Badge>
          )}
          {skill.availabilitySummary?.nextAvailableLabel && (
            <span className="tag">{skill.availabilitySummary.nextAvailableLabel}</span>
          )}
        </div>
      </div>

      <div className="right">
        <div className="price">
          ₹{effectiveRupees}
          <small>
            {isBoosted ? `was ₹${baseRupees} · ` : ''}
            {formatDuration(skill.durationMinutes)}
          </small>
        </div>
        <div className="flex items-center gap-2">
          {to && (
            <Button variant="outline" to={to}>view profile</Button>
          )}
          {bookTo && <Button to={bookTo}>book</Button>}
          {onEdit && (
            <Button variant="outline" onClick={() => onEdit(skill)}>edit</Button>
          )}
          {onDeactivate && skill.isActive && (
            <Button variant="ghost" onClick={() => onDeactivate(skill)}>deactivate</Button>
          )}
          {onActivate && !skill.isActive && (
            <Button variant="outline" onClick={() => onActivate(skill)}>activate</Button>
          )}
        </div>
      </div>
    </div>
  );
}
