import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageShell from '../components/layout/PageShell';
import Spinner from '../components/common/Spinner';
import SlotPicker, { getTodayISTDate, } from '../components/sessions/SlotPicker';
import BookingPanel from '../components/sessions/BookingPanel';
import PriceBreakdown from '../components/payments/PriceBreakdown';
import PayButton from '../components/payments/PayButton';
import api from '../api/axios';

export default function BookSession() {
  const { skillId } = useParams();
  const [skillData, setSkillData] = useState(null);
  const [selectedDate, setSelectedDate] = useState(getTodayISTDate);
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState(false);
  const [error, setError] = useState('');
  const [createdSession, setCreatedSession] = useState(null);

  useEffect(() => {
    let active = true;
    api
      .get(`/skills/${skillId}`)
      .then((res) => {
        if (active) setSkillData(res.data);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.error?.message || 'Skill not found');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [skillId]);

  useEffect(() => {
    if (!skillData) return;
    let active = true;
    setSelectedSlot(null);
    api
      .get(`/skills/${skillId}/slots`, { params: { date: selectedDate } })
      .then((res) => {
        if (active) setSlots(res.data.slots || []);
      })
      .catch(() => {
        if (active) setSlots([]);
      });
    return () => {
      active = false;
    };
  }, [skillId, selectedDate, skillData]);

  const handleConfirm = async () => {
    if (!selectedSlot) return;
    setBooking(true);
    setError('');
    try {
      const { data } = await api.post('/sessions', {
        skillId,
        scheduledAt: selectedSlot.startAt,
      });
      setCreatedSession(data.session);
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not create booking');
    } finally {
      setBooking(false);
    }
  };

  return (
    <PageShell>
      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : !skillData ? (
        <p className="mono" style={{ padding: '48px 0', color: 'var(--accent)' }}>{error || 'Skill not found'}</p>
      ) : createdSession ? (
        <div className="mx-auto max-w-lg card" style={{ padding: 28, marginTop: 40 }}>
          <span className="eyebrow">checkout</span>
          <h1 style={{ marginTop: 10 }}>Complete your payment</h1>
          <p className="mono" style={{ marginTop: 10 }}>
            slot held in pending_payment
          </p>
          <PriceBreakdown
            basePrice={createdSession.basePrice}
            boostAmount={createdSession.boostApplied || 0}
            discountAmount={createdSession.discountApplied || 0}
          />
          {error && <p className="mono" style={{ color: 'var(--accent)' }}>{error}</p>}
          <PayButton
            sessionId={createdSession._id}
            onError={setError}
            onSuccess={() => {
              window.location.assign(`/sessions`);
            }}
          />
          <Link to="/sessions" className="linkline" style={{ display: 'inline-block', marginTop: 16 }}>
            view my sessions
          </Link>
        </div>
      ) : (
        <div className="page">
          <span className="crumb">book a session</span>
          <div className="tp">
          <div>
            <div style={{ marginTop: 18 }}>
              <h1>Book {skillData.skill.name}</h1>
              <p className="who__meta">with {skillData.teacher.name}</p>
            </div>

            <div style={{ marginTop: 26 }}>
            <SlotPicker
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              slots={slots}
              selectedSlot={selectedSlot}
              onSelectSlot={setSelectedSlot}
            />
            </div>
          </div>

          <BookingPanel
            skill={skillData.skill}
            teacher={skillData.teacher}
            price={skillData.price}
            selectedSlot={selectedSlot}
            onConfirm={handleConfirm}
            loading={booking}
            error={error}
          />
          </div>
        </div>
      )}
    </PageShell>
  );
}
