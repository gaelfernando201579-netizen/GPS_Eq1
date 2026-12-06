import { Router } from 'express';
import {
  obtenerPerfil,
  actualizarPerfil,
  obtenerDatosTransferenciaPropio,
  guardarDatosTransferenciaVendedor,
  obtenerDatosTransferenciaPorVendedor
} from '../controllers/userController.js';
import { verificarToken } from '../middleware/auth.js';

const router = Router();
router.get('/perfil', verificarToken, obtenerPerfil);
router.put('/perfil', verificarToken, actualizarPerfil);
router.get('/datos-transferencia', verificarToken, obtenerDatosTransferenciaPropio);
router.put('/datos-transferencia', verificarToken, guardarDatosTransferenciaVendedor);
router.get('/:id/datos-transferencia', verificarToken, obtenerDatosTransferenciaPorVendedor);

export default router;