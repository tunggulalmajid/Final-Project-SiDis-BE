const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const repo = require('../repositories/authMasterRepo');
const { AppError } = require('../utils/response');

const JWT_SECRET = process.env.JWT_SECRET || 'posyandu_super_secret_jwt_key_change_in_production_2026';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';
const BCRYPT_ROUNDS = 12;

async function registerMasyarakat(payload) {
  const posyandu = await repo.findPosyanduByUuid(payload.posyandu_uuid);
  if (!posyandu) {
    throw new AppError(404, 'Unit Posyandu tidak ditemukan.', 'POSYANDU_NOT_FOUND');
  }

  const existing = await repo.findUserByEmail(payload.email);
  if (existing) {
    throw new AppError(409, 'Email sudah terdaftar.', 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(payload.password, BCRYPT_ROUNDS);
  const created = await repo.createUser({
    uuid: uuidv4(),
    nik: payload.nik,
    nama_lengkap: payload.nama_lengkap,
    email: payload.email,
    no_hp: payload.no_hp,
    password_hash: passwordHash,
    role: 'masyarakat',
    puskesmas_id: null,
    posyandu_id: posyandu.id,
    is_active: true
  });

  return created;
}

async function login(email, password) {
  const user = await repo.findUserByEmail(email);
  if (!user) {
    throw new AppError(401, 'Email atau kata sandi salah.', 'INVALID_CREDENTIALS');
  }

  if (!user.is_active) {
    throw new AppError(403, 'Akun pengguna tidak aktif.', 'ACCOUNT_INACTIVE');
  }

  const match = await bcrypt.compare(password, user.password_hash);
  if (!match) {
    throw new AppError(401, 'Email atau kata sandi salah.', 'INVALID_CREDENTIALS');
  }

  await repo.updateLastLogin(user.id);

  const tokenPayload = {
    user_id: user.id,
    user_uuid: user.uuid,
    role: user.role,
    puskesmas_id: user.puskesmas_id || null,
    posyandu_id: user.posyandu_id || null
  };

  const accessToken = jwt.sign(tokenPayload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

  return {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: JWT_EXPIRES_IN,
    user: {
      id: user.id,
      uuid: user.uuid,
      nama_lengkap: user.nama_lengkap,
      email: user.email,
      role: user.role,
      puskesmas_id: user.puskesmas_id,
      puskesmas_uuid: user.puskesmas_uuid,
      posyandu_id: user.posyandu_id,
      posyandu_uuid: user.posyandu_uuid
    }
  };
}

async function getProfile(userUuid) {
  const user = await repo.findUserByUuid(userUuid);
  if (!user) {
    throw new AppError(404, 'Pengguna tidak ditemukan.', 'USER_NOT_FOUND');
  }
  return user;
}

async function updateProfile(userUuid, payload) {
  const current = await repo.findUserByUuid(userUuid);
  if (!current) {
    throw new AppError(404, 'Pengguna tidak ditemukan.', 'USER_NOT_FOUND');
  }

  if (payload.email) {
    const emailConflict = await repo.findUserByEmailExcludingUuid(payload.email, userUuid);
    if (emailConflict) {
      throw new AppError(409, 'Email sudah digunakan oleh akun lain.', 'EMAIL_EXISTS');
    }
  }

  if (payload.nik) {
    const nikConflict = await repo.findUserByNikExcludingUuid(payload.nik, userUuid);
    if (nikConflict) {
      throw new AppError(409, 'NIK sudah terdaftar pada akun lain.', 'NIK_EXISTS');
    }
  }

  return repo.updateUserProfile(userUuid, {
    nama_lengkap: payload.nama_lengkap,
    email: payload.email,
    no_hp: payload.no_hp !== undefined ? payload.no_hp : current.no_hp,
    nik: payload.nik !== undefined ? payload.nik : current.nik
  });
}

async function updatePassword(userUuid, currentPassword, newPassword) {
  const user = await repo.findUserByUuidWithHash(userUuid);
  if (!user) {
    throw new AppError(404, 'Pengguna tidak ditemukan.', 'USER_NOT_FOUND');
  }

  const match = await bcrypt.compare(currentPassword, user.password_hash);
  if (!match) {
    throw new AppError(422, 'Kata sandi saat ini tidak sesuai.', 'INVALID_CURRENT_PASSWORD');
  }

  if (currentPassword === newPassword) {
    throw new AppError(422, 'Kata sandi baru tidak boleh sama dengan kata sandi saat ini.', 'SAME_PASSWORD');
  }

  const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  await repo.updateUserPasswordHash(userUuid, newHash);
}

module.exports = { registerMasyarakat, login, getProfile, updateProfile, updatePassword };
