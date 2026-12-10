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

const updateProfileSchema = z.object({
  nama_lengkap: z.string().min(2).max(150),
  email: z.string().email(),
  no_hp: z.string().max(20).optional().nullable(),
  nik: z
    .string()
    .regex(/^\d{16}$/, 'NIK harus terdiri dari 16 digit angka.')
    .optional()
    .nullable()
    .or(z.literal(''))
});

const updatePasswordSchema = z
  .object({
    current_password: z.string().min(1, 'Kata sandi saat ini wajib diisi.'),
    new_password: z.string().min(8, 'Kata sandi baru minimal 8 karakter.'),
    confirm_password: z.string().min(8, 'Konfirmasi kata sandi minimal 8 karakter.')
  })
  .refine((data) => data.new_password === data.confirm_password, {
    message: 'Konfirmasi kata sandi baru tidak cocok.',
    path: ['confirm_password']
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

async function updateMe(req, res, next) {
  try {
    const payload = updateProfileSchema.parse(req.body);
    const updated = await authService.updateProfile(req.userContext.userUuid, {
      ...payload,
      nik: payload.nik ? payload.nik : null,
      no_hp: payload.no_hp ? payload.no_hp : null
    });
    return sendSuccess(res, 200, 'Profil pengguna berhasil diperbarui.', updated);
  } catch (err) {
    return next(err);
  }
}

async function updatePassword(req, res, next) {
  try {
    const payload = updatePasswordSchema.parse(req.body);
    await authService.updatePassword(
      req.userContext.userUuid,
      payload.current_password,
      payload.new_password
    );
    return sendSuccess(res, 200, 'Kata sandi berhasil diperbarui.', null);
  } catch (err) {
    return next(err);
  }
}

async function logout(req, res) {
  return sendSuccess(res, 200, 'Logout berhasil. Silakan hapus token di sisi klien.', null);
}

module.exports = { register, login, me, updateMe, updatePassword, logout };
