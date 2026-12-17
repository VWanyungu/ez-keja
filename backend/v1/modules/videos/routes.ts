import express, { type RequestHandler, type Router } from 'express';
import { ok, created, respond } from '../../lib/respond.js';
import { requireSession } from '../../middlewares/auth.js';
import { parseUuidParam } from '../files/schemas.js';
import { parseCreateVideoBody, parsePatchVideoBody, parseRemoveVideoBody } from './schemas.js';
import { completeVideo, createVideo, listBuildingVideos, listPublicVideoTours, removeVideo, updateVideo } from './service.js';
import { videoLimits } from '../../lib/video/limits.js';

export interface VideosRouterDeps {
  requireAuth?: RequestHandler;
}

/**
 * Video tours (BR10). Paths are absolute and mounted without a prefix in v1/index.ts. The bytes never pass
 * through the API: create returns an upload ticket for the browser, `complete` checks what arrived.
 */
export function createVideosRouter(deps: VideosRouterDeps = {}): Router {
  const router = express.Router();
  const auth = deps.requireAuth ?? requireSession();

  router.get('/buildings/:buildingId/video-tours', async (req, res) => {
    ok(res, await listPublicVideoTours(parseUuidParam(req.params.buildingId, 'buildingId')), 'Video tours');
  });

  router.get('/buildings/:buildingId/videos', auth, async (req, res) => {
    ok(res, await listBuildingVideos(req.auth!, parseUuidParam(req.params.buildingId, 'buildingId')), 'Building videos');
  });

  router.post('/buildings/:buildingId/videos', auth, async (req, res) => {
    const buildingId = parseUuidParam(req.params.buildingId, 'buildingId');
    created(res, await createVideo(req.auth!, buildingId, parseCreateVideoBody(req.body, videoLimits())), 'Video upload started');
  });

  router.post('/videos/:videoId/complete', auth, async (req, res) => {
    const video = await completeVideo(req.auth!, parseUuidParam(req.params.videoId, 'videoId'));
    respond(res, video.status === 'ready' ? 200 : 202, 'success', video, video.status === 'ready' ? 'Video is ready' : 'Video is being processed');
  });

  router.patch('/videos/:videoId', auth, async (req, res) => {
    ok(res, await updateVideo(req.auth!, parseUuidParam(req.params.videoId, 'videoId'), parsePatchVideoBody(req.body)), 'Video updated');
  });

  router.delete('/videos/:videoId', auth, async (req, res) => {
    const { reason } = parseRemoveVideoBody(req.body);
    ok(res, await removeVideo(req.auth!, parseUuidParam(req.params.videoId, 'videoId'), reason), 'Video removed');
  });

  return router;
}

export default createVideosRouter();
