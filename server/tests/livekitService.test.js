const mockCreateRoom = jest.fn();
const mockDeleteRoom = jest.fn();
const mockAddGrant = jest.fn();
const mockToJwt = jest.fn();

jest.mock('livekit-server-sdk', () => ({
  RoomServiceClient: jest.fn().mockImplementation(() => ({
    createRoom: mockCreateRoom,
    deleteRoom: mockDeleteRoom,
  })),
  AccessToken: jest.fn().mockImplementation(() => ({
    addGrant: mockAddGrant,
    toJwt: mockToJwt,
  })),
}));

const { AccessToken, RoomServiceClient } = require('livekit-server-sdk');
const {
  getLiveKitConfig,
  generateOpaqueRoomName,
  generateOpaqueIdentity,
  createRoom,
  deleteRoom,
  generateRoomToken,
} = require('../src/services/livekitService');

describe('livekitService', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      LIVEKIT_URL: 'wss://livekit.example.com',
      LIVEKIT_API_KEY: 'lk_key_123',
      LIVEKIT_API_SECRET: 'lk_secret_456',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('throws LIVEKIT_CONFIG_ERROR when required env vars are missing', () => {
    delete process.env.LIVEKIT_API_SECRET;
    expect(() => getLiveKitConfig()).toThrow('LiveKit configuration is incomplete');
  });

  it('generates opaque room names and identities', () => {
    const room = generateOpaqueRoomName();
    const id = generateOpaqueIdentity();
    expect(room).toMatch(/^room_[a-f0-9]{32}$/);
    expect(id).toMatch(/^usr_[a-f0-9]{32}$/);
  });

  it('creates a room capped at 2 participants', async () => {
    mockCreateRoom.mockResolvedValue({ name: 'room_abc', maxParticipants: 2 });
    const res = await createRoom({ roomName: 'room_abc', maxParticipants: 5 });

    expect(RoomServiceClient).toHaveBeenCalledWith(
      'wss://livekit.example.com',
      'lk_key_123',
      'lk_secret_456'
    );
    expect(mockCreateRoom).toHaveBeenCalledWith({
      name: 'room_abc',
      maxParticipants: 2,
    });
    expect(res.name).toBe('room_abc');
  });

  it('deletes a room by name', async () => {
    mockDeleteRoom.mockResolvedValue({});
    await deleteRoom('room_abc');
    expect(mockDeleteRoom).toHaveBeenCalledWith('room_abc');
  });

  it('generates a scoped room token without admin or recording grants', async () => {
    mockToJwt.mockResolvedValue('mock.jwt.token');
    const jwt = await generateRoomToken({ roomName: 'room_abc', identity: 'usr_xyz' });

    expect(AccessToken).toHaveBeenCalledWith('lk_key_123', 'lk_secret_456', {
      identity: 'usr_xyz',
      ttl: 120,
    });
    expect(mockAddGrant).toHaveBeenCalledWith({
      roomJoin: true,
      room: 'room_abc',
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    expect(jwt).toBe('mock.jwt.token');
  });

  it('rejects invalid or excessive ttlSeconds', async () => {
    await expect(
      generateRoomToken({ roomName: 'room_abc', ttlSeconds: 0 })
    ).rejects.toThrow('ttlSeconds must be between 1 and 300');

    await expect(
      generateRoomToken({ roomName: 'room_abc', ttlSeconds: 301 })
    ).rejects.toThrow('ttlSeconds must be between 1 and 300');
  });

  it('wraps LiveKit SDK errors safely on createRoom and deleteRoom', async () => {
    mockCreateRoom.mockRejectedValue(new Error('network error'));
    await expect(createRoom({ roomName: 'room_abc' })).rejects.toThrow(
      'Failed to create LiveKit room'
    );

    mockDeleteRoom.mockRejectedValue(new Error('network error'));
    await expect(deleteRoom('room_abc')).rejects.toThrow(
      'Failed to delete LiveKit room'
    );
  });

  it('treats LiveKit 404 not_found as idempotent success on deleteRoom', async () => {
    const notFoundErr = Object.assign(new Error('requested room does not exist'), {
      status: 404,
      code: 'not_found',
    });
    mockDeleteRoom.mockRejectedValueOnce(notFoundErr);

    await expect(deleteRoom('room_missing')).resolves.toEqual({
      deleted: true,
      alreadyDeleted: true,
    });
  });
});
