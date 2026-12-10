import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthScreen } from '../components/AuthScreen';
import { Layout } from '../components/Layout';
import { AiMatchCenterPage } from '../pages/AiMatchCenterPage';
import { BrowseItemsPage } from '../pages/BrowseItemsPage';
import { NotificationsPage } from '../pages/NotificationsPage';
import type { User } from '../types';

const mockUser: User = {
  id: 'usr-maya',
  name: 'Maya Chen',
  email: 'maya.chen@university.edu',
  role: 'user',
  department: 'Computer Science',
};

const mockAdmin: User = {
  id: 'usr-admin',
  name: 'Dr. Elena Vance',
  email: 'admin@university.edu',
  role: 'admin',
  department: 'Campus Security',
};

describe('ReclaimAI Frontend & Accessibility', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('AuthScreen renders accessible labelled inputs and demo login buttons', () => {
    render(<AuthScreen onSuccess={vi.fn()} />);

    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /maya chen/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /dr\. elena vance/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /create an account/i }));
    expect(screen.getByLabelText(/full name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/department/i)).toBeInTheDocument();
  });

  it('Layout provides skip link, navigation landmark, aria-current, and RBAC menu filtering', () => {
    const onNavigate = vi.fn();
    const { rerender } = render(
      <Layout
        user={mockUser}
        aiMode="mock"
        dbMode="supabase"
        activePage="matches"
        unreadNotifications={2}
        onNavigate={onNavigate}
        onLogout={vi.fn()}
      >
        <div>Content</div>
      </Layout>
    );

    expect(screen.getByText(/skip to main content/i)).toHaveAttribute('href', '#main-content');
    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('button', { name: /ai match center/i })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: /admin dashboard/i })).not.toBeInTheDocument();

    rerender(
      <Layout
        user={mockAdmin}
        aiMode="gemini"
        dbMode="supabase"
        activePage="admin"
        unreadNotifications={0}
        onNavigate={onNavigate}
        onLogout={vi.fn()}
      >
        <div>Admin Content</div>
      </Layout>
    );
    expect(screen.getByRole('button', { name: /admin dashboard/i })).toBeInTheDocument();
  });

  it('AiMatchCenterPage renders accessible progressbars for 5-axis match scores', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        matches: [
          {
            id: 'mtc-1',
            lost_item_id: 'itm-lost-1',
            found_item_id: 'itm-found-1',
            image_score: 92,
            description_score: 95,
            category_visual_score: 94,
            time_score: 93,
            location_score: 97,
            overall_confidence: 94,
            distance_meters: 34,
            time_diff_hours: 1.5,
            ai_comparison: 'Strong multimodal alignment',
            recommended_action: 'Initiate Ownership Verification',
            ai_mode: 'mock',
            status: 'pending',
            created_at: new Date().toISOString(),
            lost_title: 'Black Samsung smartphone',
            lost_category: 'Electronics',
            lost_description: 'Cracked screen near library',
            lost_images: [],
            lost_location: 'Main College Library',
            lost_occurred_at: new Date().toISOString(),
            lost_user_name: 'Maya Chen',
            found_title: 'Black smartphone with damaged screen',
            found_category: 'Electronics',
            found_description: 'Found near library entrance',
            found_images: [],
            found_location: 'College Library Entrance',
            found_occurred_at: new Date().toISOString(),
            found_user_name: 'Alex Rivera',
          },
        ],
      }),
    } as Response);

    render(<AiMatchCenterPage onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/94% potential match/i)).toBeInTheDocument();
    });

    const bars = screen.getAllByRole('progressbar');
    expect(bars.length).toBe(5);
    expect(bars[0]).toHaveAttribute('aria-valuenow', '92');
    expect(bars[1]).toHaveAttribute('aria-valuenow', '95');
  });

  it('BrowseItemsPage provides accessible filter toggle buttons and search input', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ items: [] }),
    } as Response);

    render(<BrowseItemsPage />);

    const lostBtn = screen.getByRole('button', { name: /lost items/i });
    expect(lostBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(lostBtn);
    await waitFor(() => {
      expect(lostBtn).toHaveAttribute('aria-pressed', 'true');
    });
    expect(screen.getByLabelText(/search items or locations/i)).toBeInTheDocument();
  });

  it('NotificationsPage renders keyboard-accessible notification buttons', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        notifications: [
          {
            id: 'ntf-1',
            type: 'match_found',
            title: '94% AI Match Found',
            message: 'Review in AI Match Center',
            link: '/matches',
            is_read: false,
            created_at: new Date().toISOString(),
          },
        ],
      }),
    } as Response);

    render(<NotificationsPage onNavigate={vi.fn()} onRefreshCount={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /94% ai match found/i })).toBeInTheDocument();
    });
  });
});
