import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, Modal, TouchableOpacity,
  FlatList, ActivityIndicator, Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { parentApi, formatUserError } from '../api';
import { useRealtimeRefresh } from '../realtime';
import { theme } from '../theme';

export default function NotificationCenterModal({ visible, onClose, onNavigate, onUnreadCountChange }) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL'); // 'ALL' | 'HOMEWORK' | 'ATTENDANCE' | 'FEES'

  useEffect(() => {
    if (visible) {
      loadNotifications();
    }
  }, [visible]);

  useRealtimeRefresh(['announcements', 'notifications'], () => {
    if (visible) {
      loadNotifications();
    }
  });

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const data = await parentApi.getNotifications(false, 40);
      const list = Array.isArray(data) ? data : [];
      setNotifications(list);
      if (onUnreadCountChange) {
        onUnreadCountChange(list.filter(n => !n.read_at).length);
      }
    } catch (err) {
      console.warn('Failed to load notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkRead = async (id) => {
    const nowIso = new Date().toISOString();
    setNotifications(prev => {
      const next = prev.map(n => n.id === id ? { ...n, read_at: n.read_at || nowIso } : n);
      if (onUnreadCountChange) {
        onUnreadCountChange(next.filter(n => !n.read_at).length);
      }
      return next;
    });
    try {
      await parentApi.markNotificationRead(id);
    } catch (err) {
      console.warn('Failed to mark read:', err);
    }
  };

  const handleMarkAllRead = async () => {
    const unread = notifications.filter(n => !n.read_at);
    if (unread.length === 0) return;
    const nowIso = new Date().toISOString();
    setNotifications(prev => prev.map(n => ({ ...n, read_at: n.read_at || nowIso })));
    if (onUnreadCountChange) {
      onUnreadCountChange(0);
    }
    try {
      await Promise.all(unread.map(n => parentApi.markNotificationRead(n.id)));
    } catch (err) {
      console.warn('Failed to mark all read:', err);
    }
  };

  const getEventIcon = (eventType) => {
    const t = (eventType || '').toUpperCase();
    if (t.includes('DATESHEET') || t.includes('SCHEDULE')) return '📅';
    if (t.includes('RESULT') || t.includes('MARKS') || t.includes('REPORT')) return '📊';
    if (t.includes('CHAT') || t.includes('MESSAGE')) return '💬';
    if (t.includes('DIARY')) return '📝';
    if (t.includes('HOMEWORK')) return '📚';
    if (t.includes('ATTENDANCE') || t.includes('ABSENCE')) return '🏫';
    if (t.includes('GATE')) return '🎫';
    if (t.includes('FEE')) return '💳';
    if (t.includes('HOLIDAY')) return '🏖️';
    if (t.includes('ACTIVITY') || t.includes('ANNOUNCEMENT') || t.includes('BROADCAST')) return '📢';
    if (t.includes('PROFILE')) return '📱';
    return '🔔';
  };

  const filteredList = notifications.filter(n => {
    if (filter === 'ALL') return true;
    const type = (n.event_type || '').toUpperCase();
    if (filter === 'NOTICES') return type.includes('ANNOUNCEMENT') || type.includes('BROADCAST') || type.includes('NOTICE');
    if (filter === 'HOMEWORK') return type.includes('HOMEWORK');
    if (filter === 'ATTENDANCE') return type.includes('ATTENDANCE') || type.includes('ABSENCE');
    if (filter === 'FEES') return type.includes('FEE');
    return true;
  });

  const unreadCount = notifications.filter(n => !n.read_at).length;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <View style={styles.titleRow}>
                <Text style={styles.headerTitle}>Notifications</Text>
                {unreadCount > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{unreadCount} NEW</Text>
                  </View>
                )}
              </View>
              <Text style={styles.headerSub}>Live campus notices, homework & check-ins</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {unreadCount > 0 && (
                <TouchableOpacity
                  style={{ backgroundColor: 'rgba(59, 130, 246, 0.18)', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(59, 130, 246, 0.4)' }}
                  onPress={handleMarkAllRead}
                >
                  <Text style={{ color: '#60a5fa', fontSize: 11, fontWeight: '800' }}>Mark All Read</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity style={styles.closeButton} onPress={onClose}>
                <Text style={styles.closeButtonText}>✕</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Filters */}
          <View style={styles.filterRow}>
            {['ALL', 'NOTICES', 'HOMEWORK', 'ATTENDANCE', 'FEES'].map(cat => (
              <TouchableOpacity
                key={cat}
                style={[styles.filterChip, filter === cat && styles.filterChipActive]}
                onPress={() => setFilter(cat)}
              >
                <Text style={[styles.filterChipText, filter === cat && styles.filterChipTextActive]}>
                  {cat === 'ALL' ? 'All Alerts' : cat.charAt(0) + cat.slice(1).toLowerCase()}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* List */}
          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text style={styles.loadingText}>Fetching updates...</Text>
            </View>
          ) : filteredList.length === 0 ? (
            <View style={styles.centered}>
              <Text style={styles.emptyIcon}>🎉</Text>
              <Text style={styles.emptyTitle}>You're all caught up!</Text>
              <Text style={styles.emptySub}>No notifications in this category.</Text>
            </View>
          ) : (
            <FlatList
              data={filteredList}
              keyExtractor={(item, idx) => String(item?.id ?? idx)}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => {
                const isUnread = !item.read_at;
                return (
                  <TouchableOpacity
                    style={[styles.card, isUnread && styles.cardUnread]}
                    onPress={() => {
                      handleMarkRead(item.id);
                      if (onNavigate) {
                        onNavigate(item);
                        onClose();
                      }
                    }}
                    activeOpacity={0.8}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.iconCircle}>
                        <Text style={styles.eventEmoji}>{getEventIcon(item.event_type)}</Text>
                      </View>
                      <View style={styles.titleArea}>
                        <Text style={[styles.cardTitle, isUnread && styles.cardTitleUnread]}>
                          {item.title}
                        </Text>
                        <Text style={styles.cardTime}>
                          {item.created_at ? new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Today'}
                        </Text>
                      </View>
                      {isUnread && <View style={styles.unreadDot} />}
                    </View>
                    <Text style={styles.cardMessage}>{item.message}</Text>
                  </TouchableOpacity>
                );
              }}
            />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff',
  },
  headerSub: {
    fontSize: 12,
    color: '#94a3b8',
    marginTop: 2,
  },
  badge: {
    backgroundColor: '#ef4444',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#1e293b',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeButtonText: {
    color: '#cbd5e1',
    fontSize: 16,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1e293b',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#1e293b',
  },
  filterChipActive: {
    backgroundColor: '#6366f1',
  },
  filterChipText: {
    color: '#94a3b8',
    fontSize: 12,
    fontWeight: '700',
  },
  filterChipTextActive: {
    color: '#ffffff',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  loadingText: {
    color: '#94a3b8',
    fontSize: 13,
    marginTop: 12,
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 12,
  },
  emptyTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '800',
  },
  emptySub: {
    color: '#64748b',
    fontSize: 13,
    marginTop: 4,
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
  card: {
    backgroundColor: '#1e293b',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardUnread: {
    borderColor: '#6366f1',
    backgroundColor: 'rgba(99, 102, 241, 0.08)',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 8,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0f172a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventEmoji: {
    fontSize: 18,
  },
  titleArea: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#cbd5e1',
  },
  cardTitleUnread: {
    color: '#ffffff',
    fontWeight: '800',
  },
  cardTime: {
    fontSize: 11,
    color: '#64748b',
    marginTop: 2,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#6366f1',
  },
  cardMessage: {
    fontSize: 13,
    color: '#94a3b8',
    lineHeight: 18,
    paddingLeft: 48,
  },
});
