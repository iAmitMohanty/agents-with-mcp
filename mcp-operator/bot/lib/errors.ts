export type StopBody = {
  ok: false;
  stop: true;
  retryable: boolean;
  code: string;
  message: string;
};

export function stop(code: string, message: string, retryable = false): StopBody {
  return { ok: false, stop: true, retryable, code, message };
}
