// ============================================================================
// EliteFiles | Notifications State — Signal Store
// ============================================================================

import { signal, computed } from '@angular/core';
import { AppNotification } from '../../core/models/notification.model';

export const notifications = signal<AppNotification[]>([]);
export const unreadCount = computed(() =>
  notifications().filter(n => !n.isRead).length
);

export function addNotification(notification: AppNotification): void {
  notifications.update(list => [notification, ...list]);
}

export function setNotifications(list: AppNotification[]): void {
  notifications.set(list);
}

export function clearNotifications(): void {
  notifications.set([]);
}
