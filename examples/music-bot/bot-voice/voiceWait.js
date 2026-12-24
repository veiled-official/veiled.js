export function waitForSocketConnect(socket, timeoutMs) {
  return new Promise((resolve, reject) => {
    let timer;
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
    };
    const finish = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onConnect = () => finish();
    const onError = (error) => finish(error instanceof Error ? error : new Error('Voice gateway connection failed.'));
    socket.on('connect', onConnect);
    socket.on('connect_error', onError);
    timer = setTimeout(() => finish(new Error('Could not connect to the gateway.')), timeoutMs);
  });
}

export function waitForObservableState(observable, { isReady, isFailure, timeoutMs, timeoutMessage, failureMessage }) {
  if (isReady()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let timer;
    let subscription;
    let settled = false;
    const cleanup = () => {
      clearTimeout(timer);
      subscription?.unsubscribe?.();
    };
    const finish = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    subscription = observable.subscribe((state) => {
      if (isReady(state)) finish();
      else if (isFailure(state)) finish(new Error(failureMessage(state)));
    });
    if (settled) {
      subscription?.unsubscribe?.();
      return;
    }
    timer = setTimeout(() => finish(new Error(timeoutMessage)), timeoutMs);
  });
}
