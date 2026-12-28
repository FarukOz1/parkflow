import express from 'express';
import { fileURLToPath } from 'node:url';
import { createIspark } from '../services/ispark.js';

import { createCityGeo } from '../services/cityGeo.js';
import { recommend, validPlan } from '../services/recommendations.js';

export function cityRouter(source = createIspark(), store = null, geo = createCityGeo()) {
  const router = express.Router();
  const folder = (path) => fileURLToPath(new URL(path, import.meta.url));
  router.use('/city/vendor', express.static(folder('../../node_modules/maplibre-gl/dist')));
  router.use('/city', express.static(folder('../../public/city')));
  const json = express.json({ limit: '2kb' });
  router.post('/api/city/places', json, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const q = typeof req.body?.q === 'string' ? req.body.q.trim() : '';
    if (q.length < 3 || q.length > 120) return res.status(400).json({ error: 'Adres veya yer adı girin.' });
    try {
      res.json({ places: await geo.search(q) });
    } catch (e) {
      res
        .status(e.status === 429 ? 429 : 503)
        .json({ error: 'Adres aranamadı. Haritadan hedef seçebilirsiniz.' });
    }
  });
  router.post('/api/city/recommendations', json, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!validPlan(req.body)) return res.status(400).json({ error: 'Hedef veya park tercihi geçersiz.' });
    let data;
    try {
      data = await source.list();
      if (store) data = await store.attach(data);
    } catch {
      return res.status(503).json({ error: 'Güncel İSPARK verisi alınamadı.' });
    }
    try {
      res.json(await recommend(data, req.body, source, geo));
    } catch (e) {
      res
        .status(e.status === 429 ? 429 : 503)
        .json({ error: 'Yürüyüş rotaları alınamadı. Lütfen tekrar deneyin.' });
    }
  });
  router.get(['/api/city/parks', '/api/city/parks/:id'], async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      const id = req.params.id;
      const result =
        id === undefined ? await source.list() : /^\d+$/.test(id) ? await source.detail(Number(id)) : null;
      if (!result) return res.status(404).json({ error: 'Unknown park' });
      res.json(id === undefined && store ? await store.attach(result) : result);
    } catch {
      res.status(503).json({ error: 'İSPARK verileri şu anda alınamıyor.' });
    }
  });
  return router;
}
