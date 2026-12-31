import { MongoMemoryServer } from 'mongodb-memory-server';
const m = await MongoMemoryServer.create({ instance: { port: 27017, dbName: 'skillxchange' } });
console.log('MONGO_UP', m.getUri());
setInterval(() => {}, 1 << 30);
