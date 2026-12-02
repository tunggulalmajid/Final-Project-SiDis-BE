const amqplib = require('amqplib');
const { v4: uuidv4 } = require('uuid');

const EXCHANGE = process.env.RABBITMQ_EXCHANGE || 'posyandu.events';

function getAmqpUrl() {
  const user = process.env.RABBITMQ_USER || 'posyandu_mq';
  const pass = process.env.RABBITMQ_PASSWORD || 'posyandu_mq_secret';
  const host = process.env.RABBITMQ_HOST || 'rabbitmq';
  const port = process.env.RABBITMQ_PORT || '5672';
  return `amqp://${user}:${pass}@${host}:${port}`;
}

async function publishEvent(routingKey, payload) {
  const body = JSON.stringify({ event_id: uuidv4(), ...payload });
  let conn;
  try {
    conn = await amqplib.connect(getAmqpUrl());
    const ch = await conn.createChannel();
    await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
    ch.publish(EXCHANGE, routingKey, Buffer.from(body), {
      persistent: true,
      contentType: 'application/json'
    });
    await ch.close();
  } catch (err) {
    console.warn(`[RabbitMQ Publish Warning] ${routingKey}: ${err.message}`);
  } finally {
    if (conn) {
      await conn.close().catch(() => {});
    }
  }
}

module.exports = { publishEvent };
