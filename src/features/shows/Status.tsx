import { Button } from '../../components/ui';

export function Loading({ children }: { children: string }) {
  return (
    <p role="status" className="mt-10 animate-pulse text-lg text-ink-muted motion-reduce:animate-none">
      {children}
    </p>
  );
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="mt-10">
      <p role="alert" className="mb-4 text-lg text-danger">
        {message}
      </p>
      <Button variant="quiet" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
