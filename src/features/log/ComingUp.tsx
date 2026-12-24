import { Link } from 'react-router';
import { buttonStyles } from '../../components/ui';
import { formatDate } from '../../lib/format';
import { localIsoDate } from '../../lib/setlistfm/client';
import type { Plan } from '../../lib/storage/showLog';
import { removePlan } from '../../lib/storage/showLog';
import { useShowLog } from '../../lib/storage/useShowLog';

/** Shows the user is going to, and ones that have happened and are ready to log. */
export function ComingUp() {
  const { plans } = useShowLog();
  if (plans.length === 0) return null;
  return (
    <section className="mt-8">
      <h2 className="font-display text-3xl font-semibold">Coming up</h2>
      <ul className="mt-4 space-y-4">
        {plans.map((plan) => (
          <li
            key={plan.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-stage/70 p-5"
          >
            <PlanDetails plan={plan} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlanDetails({ plan }: { plan: Plan }) {
  const { artist, date, place, id } = plan;
  const today = localIsoDate();
  // A show typed in by hand has no page of its own yet, so it has to be found first.
  const showLink = id.startsWith('plan-') ? `/artist/${artist.mbid}?year=${date.slice(0, 4)}` : `/show/${id}`;
  return (
    <>
      <div className="min-w-0">
        <p className="font-display text-2xl font-semibold">{artist.name}</p>
        <p className="text-ink-muted">{[place, formatDate(date)].filter(Boolean).join(', ')}</p>
        {date <= today && (
          <p className="mt-1 text-success">{date === today ? "It's tonight!" : 'How was it? Log it to keep it.'}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {date >= today && (
          <Link to={`/ready/${artist.mbid}`} className={buttonStyles.primary}>
            Get ready
          </Link>
        )}
        {date <= today && (
          <Link to={showLink} className={date < today ? buttonStyles.primary : buttonStyles.quiet}>
            {id.startsWith('plan-') ? 'Find it and log it' : 'Log it'}
          </Link>
        )}
        <button
          type="button"
          aria-label={`Remove ${artist.name} on ${formatDate(date)}`}
          className="cursor-pointer text-sm text-ink-muted underline underline-offset-3 hover:text-ink"
          onClick={() => removePlan(id)}
        >
          Remove
        </button>
      </div>
    </>
  );
}
