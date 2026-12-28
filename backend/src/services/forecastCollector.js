import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { attachForecast, createForecastStore } from './forecastStore.js';

// SQLite joins and neighbour searches must not pause checkout or gate requests.
if (!isMainThread && workerData?.forecastWorker) {
  const store = createForecastStore(workerData.file);
  parentPort.on('message', (data) => {
    try {
      store.capture(data);
    } catch (error) {
      console.warn('Forecast capture skipped', error.message);
    }
    parentPort.postMessage(store.snapshot());
  });
}

export function startForecasts(source, file) {
  const interval = 300000;
  let latest,
    worker,
    timer,
    stopped = false;
  const ready = Promise.withResolvers();
  // Never make the public map wait indefinitely for the first model fit.
  const timeout = setTimeout(ready.resolve, 1500);
  timeout.unref();
  function schedule() {
    clearTimeout(timeout);
    ready.resolve();
    if (!stopped) {
      timer = setTimeout(collect, interval - (Date.now() % interval) + 1000);
      timer.unref();
    }
  }
  async function collect() {
    try {
      const data = await source.list();
      if (stopped) return;
      if (data.stale) return schedule();
      if (!worker) {
        worker = new Worker(new URL(import.meta.url), { workerData: { forecastWorker: true, file } });
        worker.on('message', (snapshot) => {
          worker.unref();
          latest = snapshot;
          schedule();
        });
        worker.on('error', (error) => console.warn('Forecast worker unavailable', error.message));
        worker.on('exit', () => {
          worker = null;
          if (!stopped) {
            clearTimeout(timer);
            schedule();
          }
        });
      }
      worker.ref();
      worker.postMessage(data);
    } catch (error) {
      console.warn('İSPARK forecast collection skipped', error.message);
      schedule();
    }
  }
  collect();
  return {
    async attach(data) {
      await ready.promise;
      return attachForecast(data, latest);
    },
    close() {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(timeout);
      ready.resolve();
      return worker?.terminate();
    },
  };
}
