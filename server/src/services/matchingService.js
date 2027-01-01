const Skill = require('../models/Skill');
const User = require('../models/User');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function searchSkills({
  q = '',
  category = '',
  minPrice,
  maxPrice,
  level = '',
  minRating,
  sort = 'newest',
  page = 1,
  limit = 12,
}) {
  const filter = { isActive: true };

  if (q && q.trim()) {
    const regex = new RegExp(escapeRegex(q.trim()), 'i');
    filter.$or = [{ name: regex }, { slug: regex }, { category: regex }];
  }

  if (category && category.trim()) {
    filter.category = new RegExp(`^${escapeRegex(category.trim())}$`, 'i');
  }

  if (level && level.trim()) {
    filter.level = level.trim().toLowerCase();
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.basePrice = {};
    if (minPrice !== undefined) filter.basePrice.$gte = minPrice;
    if (maxPrice !== undefined) filter.basePrice.$lte = maxPrice;
  }

  if (minRating !== undefined && minRating > 0) {
    const eligibleOwners = await User.find({ ratingAvg: { $gte: minRating } }).distinct('_id');
    filter.owner = { $in: eligibleOwners };
  }

  const skip = (page - 1) * limit;

  if (sort === 'rating') {
    const allMatching = await Skill.find(filter)
      .sort({ createdAt: -1 })
      .populate('owner', 'name avatar bio ratingAvg ratingCount sessionsTaught')
      .lean();

    allMatching.sort((a, b) => {
      const diff = (b.owner?.ratingAvg || 0) - (a.owner?.ratingAvg || 0);
      if (diff !== 0) return diff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    const skills = allMatching.slice(skip, skip + limit);
    return { skills, count: allMatching.length, page, limit };
  }

  const sortMap = {
    price_asc: { basePrice: 1, createdAt: -1 },
    price_desc: { basePrice: -1, createdAt: -1 },
    newest: { createdAt: -1 },
  };
  const sortSpec = sortMap[sort] || sortMap.newest;

  const [skills, count] = await Promise.all([
    Skill.find(filter)
      .sort(sortSpec)
      .skip(skip)
      .limit(limit)
      .populate('owner', 'name avatar bio ratingAvg ratingCount sessionsTaught')
      .lean(),
    Skill.countDocuments(filter),
  ]);

  return { skills, count, page, limit };
}

async function matchForUser(userId) {
  const user = await User.findById(userId).select('learnTags').lean();
  const tags = (user?.learnTags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean);

  if (tags.length === 0) {
    return { skills: [], count: 0 };
  }

  const tagRegexes = tags.map((t) => new RegExp(escapeRegex(t), 'i'));

  const candidates = await Skill.find({
    isActive: true,
    owner: { $ne: userId },
    $or: [{ name: { $in: tagRegexes } }, { slug: { $in: tagRegexes } }, { category: { $in: tagRegexes } }],
  })
    .populate('owner', 'name avatar bio ratingAvg ratingCount sessionsTaught')
    .lean();

  const scored = candidates
    .map((skill) => {
      const haystack = `${skill.name} ${skill.slug} ${skill.category}`.toLowerCase();
      const overlap = tags.reduce((acc, tag) => (haystack.includes(tag) ? acc + 1 : acc), 0);
      return { skill, overlap };
    })
    .sort((a, b) => {
      if (b.overlap !== a.overlap) return b.overlap - a.overlap;
      return (b.skill.owner?.ratingAvg || 0) - (a.skill.owner?.ratingAvg || 0);
    })
    .map((entry) => entry.skill);

  return { skills: scored, count: scored.length };
}

module.exports = { searchSkills, matchForUser };
