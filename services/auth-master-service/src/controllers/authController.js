const { z } = require('zod');
const authService = require('../services/authService');
const { sendSuccess } = require('../utils/response');

const registerSchema = z.object({
  nik: z.string().min(16).max(16),
  nama_lengkap: z.string().min(2).max(150),
  email: z.string().email(),
  no_hp: z.string().min(8).max(20),
  password: z.string().min(8),
  posyandu_uuid: z.string().uuid()
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

async function register(req, res, next) {
  try {
    const payload = registerSchema.parse(req.body);
    const user = await authService.registerMasyarakat(payload);
    return sendSuccess(res, 201, 'Registrasi akun masyarakat berhasil.', user);
  } catch (err) {
    return next(err);
  }
}

async function login(req, res, next) {
  try {
    const payload = loginSchema.parse(req.body);
    const result = await authService.login(payload.email, payload.password);
    return sendSuccess(res, 200, 'Login berhasil.', result);
  } catch (err) {
    return next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await authService.getProfile(req.userContext.userUuid);
    return sendSuccess(res, 200, 'Profil pengguna berhasil diambil.', user);
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res) {
  return sendSuccess(res, 200, 'Logout berhasil. Silakan hapus token di sisi klien.', null);
}

module.exports = { register, login, me, logout };
