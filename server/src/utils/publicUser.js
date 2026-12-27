const { getEffectiveAvailability } = require('./availability');

// Privacy rule: this helper is the only way a user object leaves the server.
// Public fields: id, name, bio, ratingAvg, ratingCount, sessionsTaught, availability.
// Self-only fields (publicUser.self): adds email, learnTags, role, createdAt.
// Never includes passwordHash or any contact detail.
// Public fields: id, name, username, avatar, studyYear, bio, ratingAvg, ratingCount, sessionsTaught.
// Self-only fields (publicUser.self): adds email, phone, gender, dateOfBirth, learnTags, role, createdAt.
// Contact details (email, phone) and personal details (gender, date of birth) are never public.

function publicUser(user) {
  if (!user) return null;
  return {
    id: user._id.toString(),
    name: user.name,
    username: user.username || '',
    avatar: user.avatar || '',
    studyYear: user.studyYear || '',
    bio: user.bio,
    ratingAvg: user.ratingAvg,
    ratingCount: user.ratingCount,
    sessionsTaught: user.sessionsTaught,
    availability: getEffectiveAvailability(user.availability),
  };
}

publicUser.self = function self(user) {
  if (!user) return null;
  return {
    ...publicUser(user),
    email: user.email,
    phone: user.phone || '',
    gender: user.gender || '',
    dateOfBirth: user.dateOfBirth || null,
    learnTags: user.learnTags,
    role: user.role,
    createdAt: user.createdAt,
  };
};

module.exports = publicUser;
