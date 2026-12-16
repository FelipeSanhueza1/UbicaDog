import { io, Socket } from 'socket.io-client';

function resolveDefaultSocketUrl(): string {
  const configured = import.meta.env.VITE_SOCKET_URL;
  if (configured && String(configured).trim()) {
    return String(configured).trim();
  }
  if (
    typeof window !== 'undefined' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return window.location.origin;
  }
  return 'http://localhost:5001';
}

const SOCKET_URL = resolveDefaultSocketUrl();

export const socket: Socket = io(SOCKET_URL, {
  autoConnect: true,
  transports: ['websocket', 'polling'],
});

export function sendUserLocation(lat: number, lng: number) {
  if (socket.connected) {
    socket.emit('user:location:update', { lat, lng });
  }
}
