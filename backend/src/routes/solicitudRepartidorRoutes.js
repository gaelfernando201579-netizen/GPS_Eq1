import { Router } from 'express';
import { verificarToken } from '../middleware/auth.js';
import {
  consultarMiSolicitud,
  enviarSolicitudRepartidor,
  solicitudesPendientesRepartidor,
  revisarSolicitudRepartidor,
  listarRepartidoresActivos,
  quitarRolRepartidor
} from '../controllers/solicitudRepartidorController.js';
const router=Router();
router.use(verificarToken);
router.get('/mia',consultarMiSolicitud);
router.post('/',enviarSolicitudRepartidor);
router.get('/pendientes',solicitudesPendientesRepartidor);
router.get('/repartidores-activos',listarRepartidoresActivos);
router.delete('/repartidores/:id',quitarRolRepartidor);
router.patch('/:id/revisar',revisarSolicitudRepartidor);
export default router;
