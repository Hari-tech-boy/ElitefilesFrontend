// ============================================================================
// EliteFiles | Notification Model
// ============================================================================
export interface AppNotification {
  id: number;
  shareId: number | null;
  eventType: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}
