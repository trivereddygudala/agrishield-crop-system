import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { useAuth } from './AuthContext';
import API from '../services/api';
import { CANONICAL_MAIN_BACKEND } from '../services/api';

export const getWsUrl = (rawApiUrl, currentWindow = typeof window !== 'undefined' ? window : null) => {
  const trimmedApiUrl = (rawApiUrl || '').trim();
  if (trimmedApiUrl) {
    try {
      const urlObj = new URL(trimmedApiUrl);
      const wsProtocol = urlObj.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProtocol}//${urlObj.host}/ws`;
    } catch (e) {
      console.warn('Could not parse VITE_API_URL host, using default Local host');
    }
  }

  if (currentWindow && currentWindow.location) {
    const hostname = currentWindow.location.hostname || '';
    const isLocal = hostname === 'localhost' ||
                    hostname === '127.0.0.1' ||
                    hostname === '[::1]' ||
                    hostname.endsWith('.local');
    if (isLocal) {
      const wsProtocol = currentWindow.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProtocol}//${currentWindow.location.host}/ws`;
    }
  }

  try {
    const canonical = new URL(CANONICAL_MAIN_BACKEND);
    const wsProtocol = canonical.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProtocol}//${canonical.host}/ws`;
  } catch (e) {
    return 'wss://agrishield-crop-system.onrender.com/ws';
  }
};

export const getWsBaseUrl = (rawApiUrl, currentWindow = typeof window !== 'undefined' ? window : null) => {
  return getWsUrl(rawApiUrl, currentWindow).replace(/\/ws\/?$/, '');
};

const WebSocketContext = createContext(null);

export const WebSocketProvider = ({ children }) => {
  const { user, token } = useAuth();
  const [connectionStatus, setConnectionStatus] = useState('offline'); // 'connected' | 'reconnecting' | 'offline' | 'error'
  const [lastMessageTime, setLastMessageTime] = useState(null);
  const [lastTelemetry, setLastTelemetry] = useState(null);
  const [deviceStatusMap, setDeviceStatusMap] = useState({});
  const [unreadCount, setUnreadCount] = useState(null);
  const [latestAlert, setLatestAlert] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const pingIntervalRef = useRef(null);
  const pongTimeoutRef = useRef(null);
  const reconnectAttemptRef = useRef(0);
  const isUnmountedRef = useRef(false);
  const connectSeqRef = useRef(0);
  const subscribersRef = useRef({});

  // B9.5A (B9.5-F02): Authoritative unread count REST hydration
  const fetchUnreadCount = useCallback(async () => {
    if (!user) {
      setUnreadCount(null);
      return;
    }
    // Prevent unread badge flickering while viewing Notifications page
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/notifications')) {
      return;
    }
    try {
      const res = await API.get('/api/v1/notifications/count');
      const count = Number(res?.data?.unread_count ?? 0);
      if (!isUnmountedRef.current) {
        setUnreadCount(Number.isFinite(count) ? Math.max(0, count) : 0);
      }
    } catch (_) {
      try {
        const fallbackRes = await API.get('/api/notifications/count');
        const count = Number(fallbackRes?.data?.unread_count ?? 0);
        if (!isUnmountedRef.current) {
          setUnreadCount(Number.isFinite(count) ? Math.max(0, count) : 0);
        }
      } catch (_) {
        if (!isUnmountedRef.current) {
          setUnreadCount((prev) => (prev !== null ? prev : 0));
        }
      }
    }
  }, [user]);

  // Initial unread count hydration whenever authenticated user state becomes available
  useEffect(() => {
    if (user) {
      fetchUnreadCount();
    } else {
      setUnreadCount(null);
    }
  }, [user, fetchUnreadCount]);

  // Event subscription system for child components (e.g., DevicesPage, NotificationsPage)
  const subscribe = useCallback((eventType, callback) => {
    if (!subscribersRef.current[eventType]) {
      subscribersRef.current[eventType] = new Set();
    }
    subscribersRef.current[eventType].add(callback);
    return () => {
      if (subscribersRef.current[eventType]) {
        subscribersRef.current[eventType].delete(callback);
      }
    };
  }, []);

  const notifySubscribers = useCallback((eventType, payload) => {
    if (subscribersRef.current[eventType]) {
      subscribersRef.current[eventType].forEach((cb) => {
        try {
          cb(payload);
        } catch (err) {
          console.error(`Error in WebSocket subscriber callback for ${eventType}:`, err);
        }
      });
    }
    // Also trigger generic wildcard listeners
    if (subscribersRef.current['*']) {
      subscribersRef.current['*'].forEach((cb) => {
        try {
          cb({ type: eventType, payload });
        } catch (err) {
          console.error('Error in wildcard WebSocket subscriber:', err);
        }
      });
    }
  }, []);

  const clearTimers = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (pingIntervalRef.current) {
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    if (pongTimeoutRef.current) {
      clearTimeout(pongTimeoutRef.current);
      pongTimeoutRef.current = null;
    }
  }, []);

  const disconnect = useCallback(() => {
    connectSeqRef.current += 1;
    clearTimers();
    if (wsRef.current) {
      const socket = wsRef.current;
      wsRef.current = null;
      socket.onopen = null;
      socket.onmessage = null;
      socket.onerror = null;
      socket.onclose = null;
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close(1000, 'Client clean disconnect');
      }
    }
    setConnectionStatus('offline');
  }, [clearTimers]);

  const connect = useCallback(async () => {
    if (isUnmountedRef.current) return;
    if (!user) {
      disconnect();
      return;
    }

    const userId = user.id || user._id;
    if (!userId) return;

    // Avoid duplicate sockets if already open or connecting
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const seq = ++connectSeqRef.current;
    clearTimers();

    if (reconnectAttemptRef.current > 0) {
      setConnectionStatus('reconnecting');
    } else {
      setConnectionStatus('connecting');
    }

    const wsBaseUrl = getWsBaseUrl(
      import.meta.env?.VITE_API_URL,
      typeof window !== 'undefined' ? window : null
    );

    const storage = sessionStorage.getItem('token') ? sessionStorage : localStorage;
    const authToken = storage.getItem('token') || token || '';
    if (!authToken) {
      setConnectionStatus('offline');
      return;
    }

    let wsQuery = '';
    try {
      let ticketRes;
      try {
        ticketRes = await API.post('/api/v1/notifications/ws-ticket');
      } catch (ticketErr) {
        const statusCode = ticketErr?.response?.status;
        if (statusCode === 404 || statusCode === 405) {
          ticketRes = await API.post('/api/notifications/ws-ticket');
        } else {
          throw ticketErr;
        }
      }
      if (ticketRes?.data?.ticket) {
        wsQuery = `ticket=${encodeURIComponent(ticketRes.data.ticket)}&client=react_spa`;
      }
    } catch (ticketErr) {
      const statusCode = ticketErr?.response?.status;
      if (statusCode === 401) {
        setConnectionStatus('offline');
        return;
      }
      wsQuery = `token=${encodeURIComponent(authToken)}&client=react_spa`;
    }

    if (isUnmountedRef.current || connectSeqRef.current !== seq) return;
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const wsUrl = `${wsBaseUrl}/api/v1/notifications/ws/${userId}?${wsQuery}`;

    try {
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (isUnmountedRef.current || wsRef.current !== socket) return;
        setConnectionStatus('connected');
        reconnectAttemptRef.current = 0;
        setLastMessageTime(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }));
        fetchUnreadCount();

        // Setup ping/heartbeat interval every 30 seconds
        pingIntervalRef.current = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            try {
              if (pongTimeoutRef.current) {
                clearTimeout(pongTimeoutRef.current);
                pongTimeoutRef.current = null;
              }
              socket.send(JSON.stringify({ type: 'ping', timestamp: Date.now() }));
              // Timeout detection: if no pong received within 35 seconds, terminate connection
              pongTimeoutRef.current = setTimeout(() => {
                console.warn('WebSocket heartbeat timeout detected. Closing dead connection.');
                socket.close(4000, 'Heartbeat timeout');
              }, 35000);
            } catch (err) {
              console.error('Failed to send heartbeat ping:', err);
            }
          }
        }, 30000);
      };

      socket.onmessage = (event) => {
        if (isUnmountedRef.current || wsRef.current !== socket) return;

        // Clear pong timeout on any incoming data from server
        if (pongTimeoutRef.current) {
          clearTimeout(pongTimeoutRef.current);
          pongTimeoutRef.current = null;
        }

        const nowStr = new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' });
        setLastMessageTime(nowStr);

        try {
          const data = JSON.parse(event.data);

          // Handle pong / ack from server
          if (data.status === 'ping_ack' || data.type === 'pong') {
            return;
          }

          // Handle Notification Alerts (from NotificationService, global broadcasts, or support desk)
          if (data.type === 'new_notification' || data.type === 'notification' || data.type === 'broadcast') {
            const notif = data.notification || data;
            setLatestAlert(notif);
            if (data.unread_count !== undefined) {
              setUnreadCount(data.unread_count);
            } else {
              fetchUnreadCount();
            }
            notifySubscribers('notification', notif);
          }

          // Handle Real-Time Maintenance Mode Alerts & Instant On-Screen Popup
          else if (data.type === 'MAINTENANCE_MODE_UPDATED') {
            const maint = data.maintenance || {};
            const isEngaged = Boolean(maint.enabled);
            const notif = {
              notification_id: `maint-${Date.now()}`,
              title: isEngaged ? '🛠️ Platform Maintenance Mode' : '✅ Maintenance Completed',
              message: maint.message || (isEngaged ? 'AgriShield is undergoing scheduled cloud maintenance.' : 'Services are fully restored.'),
              category: 'system',
              priority: isEngaged ? 'Emergency' : 'Normal',
              action_url: '/dashboard'
            };
            setLatestAlert(notif);
            notifySubscribers('notification', notif);
            notifySubscribers('MAINTENANCE_MODE_UPDATED', data);
            window.dispatchEvent(new CustomEvent('agrishield-maintenance-updated', { detail: maint }));
          }

          // Handle Unread Count Updates (read, acknowledged, deleted)
          else if (data.type === 'unread_count_update' || data.type === 'unread_count') {
            const count = data.unread_count !== undefined ? data.unread_count : data.count;
            if (count !== undefined) {
              setUnreadCount(count);
              notifySubscribers('unread_count_update', count);
            }
          }

          // Handle Live Telemetry Updates (from ESP32 sensor ingestion)
          else if (data.type === 'telemetry_update') {
            setLastTelemetry(data);
            if (data.device_id) {
              setDeviceStatusMap((prev) => ({
                ...prev,
                [data.device_id]: {
                  ...prev[data.device_id],
                  status: data.status || 'online',
                  last_seen: data.timestamp || new Date().toISOString(),
                  latest_telemetry: data.telemetry || data
                }
              }));
            }
            notifySubscribers('telemetry', data);
            notifySubscribers('telemetry_update', data);
          }

          // Handle Batch Offline Telemetry Sync (when ESP32 flushes SD queue to backend)
          else if (data.type === 'telemetry_batch_synced') {
            if (data.latest_telemetry) {
              setLastTelemetry({
                type: 'telemetry_update',
                device_id: data.device_id,
                telemetry: data.latest_telemetry,
                data: data.latest_telemetry,
                timestamp: data.timestamp
              });
              if (data.device_id) {
                setDeviceStatusMap((prev) => ({
                  ...prev,
                  [data.device_id]: {
                    ...prev[data.device_id],
                    status: 'online',
                    last_seen: data.timestamp || new Date().toISOString(),
                    latest_telemetry: data.latest_telemetry
                  }
                }));
              }
            }
            notifySubscribers('telemetry_batch_synced', data);
            notifySubscribers('telemetry_update', data);
            notifySubscribers('telemetry', data);
          }

          // Handle Live Device Status / Heartbeats (B9.6: explicitly honor offline transitions)
          else if (data.type === 'device_status_update') {
            if (data.device_id) {
              setDeviceStatusMap((prev) => ({
                ...prev,
                [data.device_id]: {
                  ...prev[data.device_id],
                  status: data.status || 'offline',
                  last_seen: data.last_seen || data.timestamp || new Date().toISOString(),
                  uptime_ms: data.uptime_ms !== undefined ? data.uptime_ms : prev[data.device_id]?.uptime_ms,
                  battery: data.battery !== undefined ? data.battery : prev[data.device_id]?.battery
                }
              }));
            }
            notifySubscribers('device_status', data);
          }

          // Generic custom event dispatch
          else if (data.type) {
            notifySubscribers(data.type, data);
          }
        } catch (err) {
          console.error('Error parsing WebSocket incoming JSON payload:', err, event.data);
        }
      };

      socket.onerror = (err) => {
        if (isUnmountedRef.current || wsRef.current !== socket) return;
        setConnectionStatus('error');
      };

      socket.onclose = (event) => {
        if (isUnmountedRef.current || wsRef.current !== socket) return;
        clearTimers();
        wsRef.current = null;

        // Do not reconnect on clean client logout / termination
        if (event.code === 1000) {
          setConnectionStatus('offline');
          return;
        }

        // Stop infinite retry storm on auth rejections
        if (event.code === 4001 || event.code === 4003 || event.code === 1008) {
          console.warn(`WebSocket closed due to auth rejection (${event.code}). Ceasing automatic reconnect.`);
          setConnectionStatus('offline');
          return;
        }

        // Limit maximum reconnection attempts to 5
        if (reconnectAttemptRef.current >= 5) {
          console.warn('Max WebSocket reconnect attempts reached (5). Switching to offline/REST fallback.');
          setConnectionStatus('offline');
          return;
        }

        setConnectionStatus('reconnecting');
        const attempt = reconnectAttemptRef.current++;
        // Exponential backoff: 3s, 6s, 12s, 24s, capped at 30s
        const delay = Math.min(Math.pow(2, attempt) * 3000, 30000);
        
        reconnectTimeoutRef.current = setTimeout(() => {
          if (!isUnmountedRef.current && user) {
            connect();
          }
        }, delay);
      };
    } catch (err) {
      setConnectionStatus('error');
      clearTimers();
      wsRef.current = null;
      if (reconnectAttemptRef.current >= 5) {
        console.warn('Max WebSocket reconnect attempts reached (5). Switching to offline/REST fallback.');
        setConnectionStatus('offline');
        return;
      }
      const attempt = reconnectAttemptRef.current++;
      const delay = Math.min(Math.pow(2, attempt) * 1000, 30000);
      reconnectTimeoutRef.current = setTimeout(() => {
        if (!isUnmountedRef.current && user) {
          connect();
        }
      }, delay);
    }
  }, [user, token, clearTimers, disconnect, notifySubscribers, fetchUnreadCount]);

  // B9.6 (B9.6-F03): Client-side device status time decay (90s offline threshold)
  useEffect(() => {
    const OFFLINE_THRESHOLD_MS = 90000;
    const decayTimer = setInterval(() => {
      setDeviceStatusMap(prev => {
        let changed = false;
        const next = { ...prev };
        const now = Date.now();
        for (const devId in next) {
          const dev = next[devId];
          if (dev && dev.status === 'online' && dev.last_seen) {
            const seenTime = new Date(dev.last_seen).getTime();
            if (!isNaN(seenTime) && now - seenTime > OFFLINE_THRESHOLD_MS) {
              next[devId] = { ...dev, status: 'offline' };
              changed = true;
            }
          }
        }
        return changed ? next : prev;
      });
    }, 10000);

    return () => clearInterval(decayTimer);
  }, []);

  // Synchronize unreadCount instantly with local notification read actions
  useEffect(() => {
    const handleAllRead = () => setUnreadCount(0);
    const handleOneRead = () => setUnreadCount(prev => (prev > 0 ? prev - 1 : 0));
    window.addEventListener('agrishield_notifications_all_read', handleAllRead);
    window.addEventListener('agrishield_notification_read', handleOneRead);
    return () => {
      window.removeEventListener('agrishield_notifications_all_read', handleAllRead);
      window.removeEventListener('agrishield_notification_read', handleOneRead);
    };
  }, []);

  useEffect(() => {
    isUnmountedRef.current = false;
    if (user) {
      connect();
    } else {
      disconnect();
    }
    return () => {
      isUnmountedRef.current = true;
      disconnect();
    };
  }, [user, connect, disconnect]);

  const value = {
    connectionStatus,
    isConnected: connectionStatus === 'connected',
    lastMessageTime,
    lastTelemetry,
    deviceStatusMap,
    unreadCount,
    setUnreadCount,
    refreshUnreadCount: fetchUnreadCount,
    latestAlert,
    subscribe,
    reconnect: connect,
    disconnect
  };

  return (
    <WebSocketContext.Provider value={value}>
      {children}
    </WebSocketContext.Provider>
  );
};

export const useWebSocket = () => {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error('useWebSocket must be used within a WebSocketProvider');
  }
  return context;
};
export default WebSocketContext;
