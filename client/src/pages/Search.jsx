import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageShell from '../components/layout/PageShell';
import Button from '../components/common/Button';
import Input from '../components/common/Input';
import Select from '../components/common/Select';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import SkillCard from '../components/skills/SkillCard';
import api from '../api/axios';
import useApi from '../hooks/useApi';

const CATEGORY_OPTIONS = [
  { value: '', label: 'All categories' },
  { value: 'Programming', label: 'Programming' },
  { value: 'Design', label: 'Design' },
  { value: 'Languages', label: 'Languages' },
  { value: 'Music', label: 'Music' },
  { value: 'Academics', label: 'Academics' },
];

const LEVEL_OPTIONS = [
  { value: '', label: 'All levels' },
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];

const RATING_OPTIONS = [
  { value: '', label: 'Any rating' },
  { value: '3', label: '3+ stars' },
  { value: '4', label: '4+ stars' },
  { value: '4.5', label: '4.5+ stars' },
];

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'rating', label: 'Highest Rated' },
];

const PAGE_LIMIT = 12;

export default function Search() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') || '';
  const [q, setQ] = useState(urlQuery);
  const [category, setCategory] = useState('');
  const [level, setLevel] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [sort, setSort] = useState('newest');
  const [debouncedQ, setDebouncedQ] = useState('');

  const [results, setResults] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  const buildParams = useCallback(
    (targetPage) => {
      const params = {
        q: debouncedQ,
        category,
        sort,
        page: targetPage,
        limit: PAGE_LIMIT,
      };
      if (level) params.level = level;
      if (minPrice !== '' && !Number.isNaN(Number(minPrice))) {
        params.minPrice = Math.round(Number(minPrice) * 100);
      }
      if (maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
        params.maxPrice = Math.round(Number(maxPrice) * 100);
      }
      if (minRating !== '') params.minRating = minRating;
      return params;
    },
    [debouncedQ, category, level, minPrice, maxPrice, minRating, sort]
  );

  const fetchSearch = useCallback(
    async (targetPage = 1) => {
      const { data } = await api.get('/skills', { params: buildParams(targetPage) });
      return data;
    },
    [buildParams]
  );

  const fetchMatches = useCallback(async () => {
    const { data } = await api.get('/skills/matches');
    return data;
  }, []);

  const searchApi = useApi(fetchSearch);
  const matchesApi = useApi(fetchMatches);

  useEffect(() => {
    setQ((prev) => (prev === urlQuery ? prev : urlQuery));
  }, [urlQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(q);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (q.trim()) next.set('q', q.trim());
          else next.delete('q');
          return next;
        },
        { replace: true }
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [q, setSearchParams]);

  const priceRangeError =
    minPrice !== '' &&
    maxPrice !== '' &&
    !Number.isNaN(Number(minPrice)) &&
    !Number.isNaN(Number(maxPrice)) &&
    Number(minPrice) > Number(maxPrice)
      ? 'Min price cannot exceed max price.'
      : '';

  useEffect(() => {
    if (priceRangeError) {
      setResults([]);
      setTotalCount(0);
      setPage(1);
      return undefined;
    }

    let active = true;
    setPage(1);
    searchApi.run(1).then((data) => {
      if (!active || !data) return;
      setResults(data.items || []);
      setTotalCount(data.count || 0);
    });
    return () => {
      active = false;
    };
  }, [debouncedQ, category, level, minPrice, maxPrice, minRating, sort, priceRangeError]);

  useEffect(() => {
    matchesApi.run();
  }, []);

  const handleLoadMore = async () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const data = await fetchSearch(nextPage);
      setResults((prev) => [...prev, ...(data.items || [])]);
      setTotalCount(data.count || 0);
      setPage(nextPage);
    } finally {
      setLoadingMore(false);
    }
  };

  const matches = matchesApi.data?.items || [];
  const hasMore = results.length < totalCount;

  return (
    <PageShell>
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-semibold text-charcoal">Find a skill</h1>
          <p className="mt-1 text-sm text-charcoal/70">
            Browse active peer-taught skills or jump into your personalised matches.
          </p>
        </div>

        <div className="space-y-3">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                id="search-q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search by skill name or category (e.g. python)"
              />
            </div>
            <Select
              id="search-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={CATEGORY_OPTIONS}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-5">
            <Select
              id="search-level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              options={LEVEL_OPTIONS}
            />
            <Input
              id="search-min-price"
              type="number"
              min="0"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="Min ₹"
            />
            <Input
              id="search-max-price"
              type="number"
              min="0"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max ₹"
            />
            <Select
              id="search-min-rating"
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              options={RATING_OPTIONS}
            />
            <Select
              id="search-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              options={SORT_OPTIONS}
            />
          </div>
        </div>

        {matches.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-charcoal">Matches you</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {matches.map((item) => (
                <SkillCard
                  key={item.skill._id}
                  skill={item.skill}
                  teacher={item.teacher}
                  price={item.price}
                  to={item.teacher ? `/teachers/${item.teacher._id || item.teacher.id}` : undefined}
                  bookTo={`/book/${item.skill._id}`}
                />
              ))}
            </div>
          </section>
        )}

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-charcoal">All skills</h2>

          {priceRangeError ? (
            <p className="text-sm font-semibold text-red-600">{priceRangeError}</p>
          ) : searchApi.loading ? (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          ) : searchApi.error ? (
            <p className="text-sm font-semibold text-charcoal">{searchApi.error}</p>
          ) : results.length === 0 ? (
            <EmptyState message="No matching skills found." />
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {results.map((item) => (
                  <SkillCard
                    key={item.skill._id}
                    skill={item.skill}
                    teacher={item.teacher}
                    price={item.price}
                    to={item.teacher ? `/teachers/${item.teacher._id || item.teacher.id}` : undefined}
                  bookTo={`/book/${item.skill._id}`}
                  />
                ))}
              </div>
              {hasMore && (
                <div className="flex justify-center pt-4">
                  <Button
                    variant="outline"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                  >
                    {loadingMore ? 'Loading...' : 'Load more'}
                  </Button>
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </PageShell>
  );
}
