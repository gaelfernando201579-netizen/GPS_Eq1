
import { Router } from 'express';

import {
  login,
  loginOAuth,
  registro,
  solicitarCodigoPassword,
  verificarCodigoPassword,
  confirmarCambioPassword,
  cambiarPasswordAutenticado,
  obtenerSesionActual
} from '../controllers/authController.js';

const router = Router();

router.post('/login', login);
router.post('/oauth', loginOAuth);
router.post('/registro', registro);
router.get('/sesion', obtenerSesionActual);

router.post('/recuperar-password/solicitar', solicitarCodigoPassword);
router.post('/recuperar-password/verificar', verificarCodigoPassword);
router.post('/recuperar-password/confirmar', confirmarCambioPassword);

router.patch('/cambiar-password', cambiarPasswordAutenticado);

export default router;
