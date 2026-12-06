'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock, AlertTriangle, CheckCircle2, RefreshCw, Search, Eye, ArrowUpDown } from 'lucide-react';
import { Card } from '@/shared/components/views/Card';
import { StatCard } from '@/shared/components/views/StatCard';
import { Button } from '@/shared/components/views/Button';

interface ExpiringItem {
  subscriptionId: string;
  userId: string;
  clientId: string | null;
  zerodhaClientId: string | null;
  name: string;
  email: string;
  mobile: string | null;
  planName: string;
  planPrice: number;
  endDate: string;
  status: string;
  diffDays: number;
  category: 'expiring_soon' | 'expired';
}

export default function ExpiringClientsPage() {
  const [items, setItems] = useState<ExpiringItem[]>([]);
  const [counts, setCounts] = useState({ total: 0, expiringSoon: 0, expired: 0 });
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'expiring_soon' | 'expired'>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'planName' | 'endDate' | 'diffDays'>('endDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (col: 'name' | 'planName' | 'endDate' | 'diffDays') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/expiring-subscriptions', { cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setItems(data.items || []);
        setCounts(data.counts || { total: 0, expiringSoon: 0, expired: 0 });
      }
    } catch (err) {
      console.error('Failed to fetch expiring subscriptions:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filtered = items
    .filter((item) => {
      if (filter !== 'all' && item.category !== filter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (item.name || '').toLowerCase().includes(q) ||
        (item.email || '').toLowerCase().includes(q) ||
        (item.mobile || '').toLowerCase().includes(q) ||
        (item.planName || '').toLowerCase().includes(q) ||
        (item.zerodhaClientId || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      if (sortBy === 'name') return a.name.localeCompare(b.name) * mul;
      if (sortBy === 'planName') return a.planName.localeCompare(b.planName) * mul;
      if (sortBy === 'diffDays') return (a.diffDays - b.diffDays) * mul;
      return (new Date(a.endDate).getTime() - new Date(b.endDate).getTime()) * mul;
    });

  const formatExpiryLabel = (diffDays: number) => {
    if (diffDays === 0) return 'Expires Today';
    if (diffDays === 1) return 'Expires in 1 day';
    if (diffDays > 1) return `Expires in ${diffDays} days`;
    const ago = Math.abs(diffDays);
    return ago === 1 ? 'Expired 1 day ago' : `Expired ${ago} days ago`;
  };

  return (
    <div style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{ fontSize: '24px', fontWeight: 800, color: 'var(--text-heading)', marginBottom: '4px' }}>
              Expiring & Expired Plans
            </h1>
            <p style={{ fontSize: '13.5px', color: 'var(--text-muted)' }}>
              Clients whose subscription expires within 7 days or has already expired.
            </p>
          </div>
          <Button variant="secondary" onClick={fetchData} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <RefreshCw size={15} /> Refresh
          </Button>
        </div>

        {/* Summary Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px', marginBottom: '24px' }}>
          <StatCard
            title="Expiring Soon (≤7 Days)"
            value={counts.expiringSoon}
            subtitle="Requires renewal follow-up"
            icon={<Clock size={22} color="#d97706" />}
          />
          <StatCard
            title="Already Expired"
            value={counts.expired}
            subtitle="Inactive / overdue plans"
            icon={<AlertTriangle size={22} color="#dc2626" />}
          />
        </div>

        {/* Filter & Search */}
        <Card style={{ padding: '20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                { key: 'all', label: `All (${counts.total})` },
                { key: 'expiring_soon', label: `Expiring Soon (${counts.expiringSoon})` },
                { key: 'expired', label: `Expired (${counts.expired})` },
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setFilter(tab.key as any)}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '999px',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: filter === tab.key ? 'none' : '1px solid var(--border)',
                    background: filter === tab.key ? 'var(--primary)' : 'transparent',
                    color: filter === tab.key ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div style={{ position: 'relative', minWidth: '260px' }}>
              <Search size={15} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, mobile, plan..."
                style={{
                  width: '100%',
                  padding: '9px 12px 9px 36px',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text-heading)',
                  fontSize: '13px',
                }}
              />
            </div>
          </div>

          {loading ? (
            <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
              Loading expiring subscriptions...
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px', color: 'var(--text-muted)' }}>
              <CheckCircle2 size={32} style={{ margin: '0 auto 10px', color: '#16a34a' }} />
              <div style={{ fontWeight: 600 }}>No clients found in this category.</div>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '12px', textTransform: 'uppercase' }}>
                    <th onClick={() => handleSort('name')} style={{ padding: '12px 10px', cursor: 'pointer', userSelect: 'none' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>Client <ArrowUpDown size={12} /></span>
                    </th>
                    <th style={{ padding: '12px 10px' }}>Contact</th>
                    <th onClick={() => handleSort('planName')} style={{ padding: '12px 10px', cursor: 'pointer', userSelect: 'none' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>Plan <ArrowUpDown size={12} /></span>
                    </th>
                    <th onClick={() => handleSort('endDate')} style={{ padding: '12px 10px', cursor: 'pointer', userSelect: 'none' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>Expiry Date <ArrowUpDown size={12} /></span>
                    </th>
                    <th onClick={() => handleSort('diffDays')} style={{ padding: '12px 10px', cursor: 'pointer', userSelect: 'none' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>Status <ArrowUpDown size={12} /></span>
                    </th>
                    <th style={{ padding: '12px 10px', textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const isExpired = item.category === 'expired';
                    return (
                      <tr key={item.subscriptionId} style={{ borderBottom: '1px solid var(--border-light)' }}>
                        <td style={{ padding: '14px 10px', fontWeight: 700, color: 'var(--text-heading)' }}>
                          {item.name}
                          {item.zerodhaClientId && (
                            <div style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)' }}>
                              ID: {item.zerodhaClientId}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '14px 10px', color: 'var(--text-secondary)' }}>
                          <div>{item.email}</div>
                          {item.mobile && (
                            <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>📱 {item.mobile}</div>
                          )}
                        </td>
                        <td style={{ padding: '14px 10px', fontWeight: 600 }}>
                          {item.planName}
                        </td>
                        <td style={{ padding: '14px 10px', color: 'var(--text-secondary)' }}>
                          {new Date(item.endDate).toLocaleDateString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </td>
                        <td style={{ padding: '14px 10px' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '4px 10px',
                              borderRadius: '999px',
                              fontSize: '12px',
                              fontWeight: 700,
                              backgroundColor: isExpired ? '#fee2e2' : '#fef3c7',
                              color: isExpired ? '#dc2626' : '#d97706',
                            }}
                          >
                            {formatExpiryLabel(item.diffDays)}
                          </span>
                        </td>
                        <td style={{ padding: '14px 10px', textAlign: 'right' }}>
                          {item.clientId ? (
                            <Link
                              href={`/admin/clients/${item.clientId}`}
                              title="View Client"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '32px',
                                height: '32px',
                                borderRadius: '8px',
                                color: 'var(--primary)',
                                textDecoration: 'none',
                              }}
                            >
                              <Eye size={17} />
                            </Link>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
  );
}
