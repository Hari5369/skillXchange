const mongoose = require('mongoose');
const Skill = require('../models/Skill');
const User = require('../models/User');
const ApiError = require('../utils/apiError');
const asyncHandler = require('../utils/asyncHandler');
const publicUser = require('../utils/publicUser');
const { validateAndNormalizeAvailability, getEffectiveAvailability } = require('../utils/availability');
const { priceForSkill } = require('../services/pricingService');
const { getNextAvailableSummaryMap } = require('./sessionController');

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const PHONE_RE = /^[0-9]{10,15}$/;
const AVATAR_RE = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/;
const AVATAR_MAX_CHARS = 200000;
const GENDERS = ['female', 'male', 'other', 'prefer-not-to-say'];
const STUDY_YEARS = ['1', '2', '3', '4'];

const getMe = asyncHandler(async (req, res) => {
  const skills = await Skill.find({ owner: req.user._id }).sort({ createdAt: -1 });
  res.status(200).json({
    user: publicUser.self(req.user),
    skills,
    learnTags: req.user.learnTags || [],
  });
});

function fail(field, message) {
  throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed', { [field]: message });
}

const updateMe = asyncHandler(async (req, res) => {
  const { name, bio, learnTags, availability, username, phone, gender, dateOfBirth, studyYear, avatar } = req.body;

  if (name !== undefined) {
    req.user.name = name.trim();
  }

  if (bio !== undefined) {
    if (typeof bio !== 'string' || bio.length > 300) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Bio must be 300 characters or fewer', {
        bio: 'Bio must be 300 characters or fewer',
      });
    }
    req.user.bio = bio;
  }

  if (learnTags !== undefined) {
    if (!Array.isArray(learnTags)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'learnTags must be an array of strings', {
        learnTags: 'learnTags must be an array of strings',
      });
    }
    const normalized = [];
    for (const tag of learnTags) {
      if (typeof tag !== 'string' || tag.trim() === '') {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Each tag must be a non-empty string', {
          learnTags: 'Each tag must be a non-empty string',
        });
      }
      const clean = tag.trim().toLowerCase();
      if (!normalized.includes(clean)) {
        normalized.push(clean);
      }
    }
    req.user.learnTags = normalized;
  }

  if (availability !== undefined) {
    const result = validateAndNormalizeAvailability(availability);
    if (result.error) {
      throw new ApiError(400, 'VALIDATION_ERROR', result.error, {
        availability: result.error,
      });
    }
    req.user.availability = result.value;
  }

  if (username !== undefined) {
    const clean = String(username).trim().toLowerCase().replace(/^@/, '');
    if (clean === '') {
      req.user.username = undefined;
    } else {
      if (!USERNAME_RE.test(clean)) {
        fail('username', 'Use 3 to 20 letters, numbers or underscores');
      }
      const taken = await User.findOne({ username: clean, _id: { $ne: req.user._id } }).lean();
      if (taken) {
        throw new ApiError(409, 'USERNAME_TAKEN', 'Username is already taken', {
          username: 'This username is already taken',
        });
      }
      req.user.username = clean;
    }
  }

  if (phone !== undefined) {
    const clean = String(phone).replace(/[\s()-]/g, '');
    if (clean === '') {
      req.user.phone = '';
    } else {
      if (!PHONE_RE.test(clean)) {
        fail('phone', 'Enter a phone number with 10 to 15 digits');
      }
      req.user.phone = clean;
    }
  }

  if (gender !== undefined) {
    const clean = String(gender).trim().toLowerCase();
    if (clean !== '' && !GENDERS.includes(clean)) {
      fail('gender', 'Choose male, female, other or prefer not to say');
    }
    req.user.gender = clean;
  }

  if (dateOfBirth !== undefined) {
    if (dateOfBirth === '' || dateOfBirth === null) {
      req.user.dateOfBirth = null;
    } else {
      const dob = new Date(dateOfBirth);
      if (Number.isNaN(dob.getTime())) {
        fail('dateOfBirth', 'Enter a valid date of birth');
      }
      if (dob.getTime() > Date.now()) {
        fail('dateOfBirth', 'Date of birth cannot be in the future');
      }
      if (dob.getUTCFullYear() < 1900) {
        fail('dateOfBirth', 'Enter a year after 1900');
      }
      req.user.dateOfBirth = dob;
    }
  }

  if (studyYear !== undefined) {
    const clean = String(studyYear).trim();
    if (clean !== '' && !STUDY_YEARS.includes(clean)) {
      fail('studyYear', 'Year of study must be 1, 2, 3 or 4');
    }
    req.user.studyYear = clean;
  }

  if (avatar !== undefined) {
    if (avatar === '' || avatar === null) {
      req.user.avatar = '';
    } else {
      if (typeof avatar !== 'string' || avatar.length > AVATAR_MAX_CHARS) {
        fail('avatar', 'Photo is too large, please pick one under 150 KB');
      }
      if (!AVATAR_RE.test(avatar)) {
        fail('avatar', 'Photo must be a PNG, JPG or WebP image');
      }
      req.user.avatar = avatar;
    }
  }

  await req.user.save();
  res.status(200).json({ user: publicUser.self(req.user) });
});

const getPublicTeacher = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new ApiError(404, 'NOT_FOUND', 'Teacher not found');
  }

  const user = await User.findById(id).lean();
  if (!user) {
    throw new ApiError(404, 'NOT_FOUND', 'Teacher not found');
  }

  const rawSkills = await Skill.find({ owner: user._id, isActive: true }).sort({ createdAt: -1 }).lean();
  const availMap = await getNextAvailableSummaryMap(
    rawSkills.map((skill) => ({
      key: skill._id.toString(),
      teacherId: user._id,
      durationMinutes: skill.durationMinutes,
    }))
  );
  const skills = rawSkills.map((skill) => ({
    skill,
    price: priceForSkill(skill, user),
    availabilitySummary: availMap.get(skill._id.toString()) || null,
  }));

  res.status(200).json({
    user: publicUser(user),
    availability: getEffectiveAvailability(user.availability),
    skills,
    priceSummary: {
      isNewTeacher: user.ratingCount === 0,
    },
  });
});

module.exports = { getMe, updateMe, getPublicTeacher };
