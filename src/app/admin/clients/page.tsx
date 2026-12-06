'use client';

import React, { useState, useEffect } from 'react';
import { useAppViewModel } from '../../../shared/viewmodels/AppContext';
import { Card } from '../../../shared/components/views/Card';
import { StatCard } from '../../../shared/components/views/StatCard';
import { Button } from '../../../shared/components/views/Button';
import { Modal } from '../../../shared/components/views/Modal';
import Link from 'next/link';
import { Plus, Eye, EyeOff, Trash2, Search, Filter, Download, TrendingUp, ChevronLeft, ChevronRight, ExternalLink, RefreshCw, LogIn, MoreVertical, Users, UserCheck, UserX, Zap, User, Tag, Lightbulb, Wallet, BarChart2, Crown, CheckCircle2, Settings } from 'lucide-react';
import { api } from '../../../shared/services/api';
import { API_ENDPOINTS } from '../../../core/constants';

export default function ClientsPage() {
  const { clients, addClient, deleteClient, updateClient, loading } = useAppViewModel();
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [generatedCreds, setGeneratedCreds] = useState<{ userId: string; password: string } | null>(null);
  const [confirmModal, setConfirmModal] = useState<{ isOpen: boolean; id: string; nextStatus: string } | null>(null);
  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{ isOpen: boolean; id: string; name: string } | null>(null);
  const [credentialsModal, setCredentialsModal] = useState<{
    isOpen: boolean;
    client: any;
    totpCode?: string;
    totpRemaining?: number;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [isConnectingId, setIsConnectingId] = useState<string | null>(null);
  const [isDisconnectingId, setIsDisconnectingId] = useState<string | null>(null);
  const [openMenuClientId, setOpenMenuClientId] = useState<string | null>(null);
  const [openMenuUpwards, setOpenMenuUpwards] = useState<boolean>(false);
  const menuContainerRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setOpenMenuClientId(null);
      }
    }
    if (openMenuClientId) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [openMenuClientId]);

  const handleConnectZerodha = async (client: any) => {
    if (client.tradingStatus !== 'active') {
      alert('This client cannot be connected to Zerodha because their Trading Status is currently set to Inactive. Please activate the client first.');
      return;
    }

    if (!client.zerodhaApiKey) {
      alert('Client Kite API Key is missing. Please enter the client\'s Kite API Key first.');
      return;
    }

    if (client.zerodhaTotpSecret) {
      setIsConnectingId(client.id);
      try {
        const res = await api.post(`${API_ENDPOINTS.CLIENTS}/${client.id}/autologin`, {});
        if (res.success && res.accessToken) {
          await updateClient(client.id, { accessToken: res.accessToken });
          setCredentialsModal(prev => prev ? {
            ...prev,
            client: {
              ...prev.client,
              accessToken: res.accessToken
            }
          } : null);
          alert('Zerodha session connected successfully via Auto-Login!');
        } else {
          alert('Auto-Login failed: ' + (res.error || 'Unknown error'));
        }
      } catch (err: any) {
        alert('Error connecting Zerodha: ' + err.message);
      } finally {
        setIsConnectingId(null);
      }
    } else {
      const confirmManual = window.confirm('You have not configured a Zerodha TOTP Secret for Auto-Login. Do you want to connect manually via the standard Zerodha login page?');
      if (confirmManual) {
        const loginUrl = `https://kite.zerodha.com/connect/login?api_key=${client.zerodhaApiKey}&v=3&redirect_params=state%3D${client.id}`;
        window.open(loginUrl, '_blank');
        setCredentialsModal(null);
      }
    }
  };

  const handleDisconnectZerodha = async (client: any) => {
    const confirmDisconnect = window.confirm('Are you sure you want to disconnect Zerodha session?');
    if (confirmDisconnect) {
      setIsDisconnectingId(client.id);
      try {
        const success = await updateClient(client.id, { accessToken: null });
        if (success) {
          setCredentialsModal(prev => prev ? {
            ...prev,
            client: {
              ...prev.client,
              accessToken: null
            }
          } : null);
          alert('Zerodha session disconnected.');
        } else {
          alert('Failed to disconnect Zerodha session.');
        }
      } catch (err: any) {
        alert('Error disconnecting Zerodha: ' + err.message);
      } finally {
        setIsDisconnectingId(null);
      }
    }
  };

  const handleCopy = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 1500);
  };

  const fetchTotp = async (clientId: string) => {
    try {
      const res = await api.get(`/api/clients/${clientId}/totp`);
      if (res.success) {
        setCredentialsModal(prev => {
          if (prev && prev.client.id === clientId) {
            return {
              ...prev,
              totpCode: res.code,
              totpRemaining: res.secondsRemaining
            };
          }
          return prev;
        });
      }
    } catch (err) {
      console.error('Error fetching TOTP:', err);
    }
  };

  useEffect(() => {
    if (!credentialsModal?.isOpen || !credentialsModal?.client?.id) return;

    const timer = setInterval(() => {
      setCredentialsModal(prev => {
        if (prev && prev.totpRemaining !== undefined) {
          if (prev.totpRemaining <= 1) {
            fetchTotp(prev.client.id);
            return { ...prev, totpRemaining: 30 };
          }
          return { ...prev, totpRemaining: prev.totpRemaining - 1 };
        }
        return prev;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [credentialsModal?.isOpen, credentialsModal?.client?.id]);

  const handleKiteLoginClick = (client: any) => {
    setCredentialsModal({
      isOpen: true,
      client
    });
    if (client.zerodhaTotpSecret) {
      fetchTotp(client.id);
    }
  };

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [connectionFilter, setConnectionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [capitalFilter, setCapitalFilter] = useState('all');
  const [productTypeFilter, setProductTypeFilter] = useState('all');

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);

  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  // Add Form State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [zerodhaClientId, setZerodhaClientId] = useState('');
  const [zerodhaApiKey, setZerodhaApiKey] = useState('');
  const [zerodhaApiSecret, setZerodhaApiSecret] = useState('');
  const [zerodhaPassword, setZerodhaPassword] = useState('');
  const [zerodhaTotpSecret, setZerodhaTotpSecret] = useState('');
  const [dedicatedIp, setDedicatedIp] = useState('');
  const [proxyUrl, setProxyUrl] = useState('');
  const [capital, setCapital] = useState('');
  const [strategies, setStrategies] = useState<any[]>([]);
  const [selectedStrategyId, setSelectedStrategyId] = useState('');
  const [productTypes, setProductTypes] = useState<any[]>([]);
  const [selectedProductTypeId, setSelectedProductTypeId] = useState('');
  const [serverIp, setServerIp] = useState('');
  const [copiedIp, setCopiedIp] = useState(false);

  // Fetch strategies & product types & server IP
  useEffect(() => {
    fetch('/api/system/public-ip')
      .then(res => res.json())
      .then(data => { if (data.success && data.ip) setServerIp(data.ip); })
      .catch(err => console.error('Failed to load server IP:', err));

    fetch('/api/admin/strategies')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.strategies) {
          setStrategies(data.strategies);
        }
      })
      .catch(err => console.error('Failed to load strategies:', err));

    fetch('/api/admin/product-types')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.productTypes) {
          setProductTypes(data.productTypes);
        }
      })
      .catch(err => console.error('Failed to load product types:', err));
  }, []);

  // Autofill prevention state
  const [focusedFields, setFocusedFields] = useState<Record<string, boolean>>({});

  const duplicateClientInModal = clients.find(c =>
    c.dedicatedIp &&
    dedicatedIp.trim() !== '' &&
    (c.dedicatedIp || '').trim() === dedicatedIp.trim()
  );
  const isModalDuplicateIp = !!duplicateClientInModal;
  const modalDuplicateClientName = duplicateClientInModal ? (duplicateClientInModal.user?.name || duplicateClientInModal.name || duplicateClientInModal.zerodhaClientId || 'another client') : '';

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !zerodhaClientId) return;

    if (isModalDuplicateIp) {
      alert(`Static IP "${dedicatedIp.trim()}" is already assigned to client "${modalDuplicateClientName}". Each client must have a unique static IP address.`);
      return;
    }

    const result = await addClient({
      name,
      email,
      mobile,
      zerodhaClientId,
      zerodhaApiKey,
      zerodhaApiSecret,
      zerodhaPassword,
      zerodhaTotpSecret,
      dedicatedIp: dedicatedIp ? dedicatedIp.trim() : null,
      proxyUrl: proxyUrl ? proxyUrl.trim() : null,
      capital: Number(capital),
      strategyId: selectedStrategyId || null,
      productTypeId: selectedProductTypeId || null,
    });
    if (result && result.success) {
      setGeneratedCreds(result.credentials);
      setIsAddModalOpen(false);
      setName('');
      setEmail('');
      setZerodhaClientId('');
      setZerodhaApiKey('');
      setZerodhaApiSecret('');
      setZerodhaPassword('');
      setZerodhaTotpSecret('');
      setDedicatedIp('');
      setProxyUrl('');
      setCapital('');
      setSelectedStrategyId('');
      setSelectedProductTypeId('');
      setFocusedFields({});
    }
  };

  const toggleClientStatus = async (id: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'active' ? 'inactive' : 'active';
    setConfirmModal({ isOpen: true, id, nextStatus });
  };

  // Filter clients logic
  const filteredAndSortedClients = React.useMemo(() => {
    const filtered = clients.filter(client => {
      const nameStr = (client.user?.name || client.name || '').toLowerCase();
      const emailStr = (client.user?.email || client.email || '').toLowerCase();
      const mobileStr = (client.user?.mobile || client.mobile || '').toLowerCase();
      const idStr = (client.zerodhaClientId || '').toLowerCase();
      const capitalStr = String(client.capital);
      const query = searchQuery.toLowerCase();

      const matchesSearch = 
        nameStr.includes(query) || 
        emailStr.includes(query) || 
        mobileStr.includes(query) ||
        idStr.includes(query) || 
        capitalStr.includes(query);
      
      const matchesConnection = connectionFilter === 'all' 
        ? true 
        : connectionFilter === 'connected' 
          ? !!client.accessToken 
          : !client.accessToken;

      const matchesStatus = statusFilter === 'all'
        ? true
        : client.tradingStatus === statusFilter;

      const matchesCapital = capitalFilter === 'all'
        ? true
        : capitalFilter === 'under_50k'
          ? Number(client.capital) < 50000
          : capitalFilter === '50k_100k'
            ? Number(client.capital) >= 50000 && Number(client.capital) <= 100000
            : Number(client.capital) > 100000;

      const matchesProductType = productTypeFilter === 'all'
        ? true
        : client.productTypeId === productTypeFilter;

      return matchesSearch && matchesConnection && matchesStatus && matchesCapital && matchesProductType;
    });

    if (!sortKey) return filtered;
    return [...filtered].sort((a, b) => {
      let aVal: any, bVal: any;
      if (sortKey === 'name') { aVal = a.user?.name || a.name || ''; bVal = b.user?.name || b.name || ''; }
      else if (sortKey === 'clientId') { aVal = a.zerodhaClientId || ''; bVal = b.zerodhaClientId || ''; }
      else if (sortKey === 'productType') { aVal = a.productType?.name || ''; bVal = b.productType?.name || ''; }
      else if (sortKey === 'strategy') { aVal = a.assignments?.[0]?.strategy?.name || ''; bVal = b.assignments?.[0]?.strategy?.name || ''; }
      else if (sortKey === 'margin') { aVal = Number(a.liveMargin != null ? a.liveMargin : a.capital || 0); bVal = Number(b.liveMargin != null ? b.liveMargin : b.capital || 0); }
      else if (sortKey === 'perDayAmount') { aVal = Number(a.perDayTradeAmount || 0); bVal = Number(b.perDayTradeAmount || 0); }
      else if (sortKey === 'session') { aVal = a.accessToken ? 1 : 0; bVal = b.accessToken ? 1 : 0; }
      else if (sortKey === 'subscription') { aVal = a.subscriptions?.some((s:any)=>s.status==='active') ? 1 : 0; bVal = b.subscriptions?.some((s:any)=>s.status==='active') ? 1 : 0; }
      else if (sortKey === 'status') { aVal = a.tradingStatus || ''; bVal = b.tradingStatus || ''; }
      else { aVal = ''; bVal = ''; }
      
      if (sortKey === 'margin') {
        const aIsNA = !(a.accessToken && a.liveMargin != null);
        const bIsNA = !(b.accessToken && b.liveMargin != null);
        if (aIsNA && !bIsNA) return 1;
        if (!aIsNA && bIsNA) return -1;
        if (aIsNA && bIsNA) return 0;
      }

      const cmp = typeof aVal === 'number' ? aVal - bVal : String(aVal).localeCompare(String(bVal));
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [clients, searchQuery, connectionFilter, statusFilter, capitalFilter, productTypeFilter, sortKey, sortDir]);

  const filteredClients = filteredAndSortedClients;

  // Pagination Logic
  const totalPages = Math.ceil(filteredClients.length / itemsPerPage);
  const activePage = Math.max(1, Math.min(currentPage, totalPages || 1));
  const indexOfLastItem = activePage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentClients = filteredClients.slice(indexOfFirstItem, indexOfLastItem);

  const totalCount = clients.length;
  const activeCount = clients.filter(c => c.tradingStatus === 'active').length;
  const inactiveCount = clients.filter(c => c.tradingStatus === 'inactive').length;
  const connectedCount = clients.filter(c => !!c.accessToken).length;
  const totalLiveMargin = clients.reduce((acc, c) => acc + (Number(c.liveMargin) || 0), 0);
  const totalPerDayAmount = clients.reduce((acc, c) => acc + (Number(c.perDayTradeAmount) || 0), 0);

  const handleExportToExcel = () => {
    const headers = ['Name', 'Email', 'Zerodha Client ID', 'Capital (INR)', 'Connection Status', 'Trading Status'];
    const rows = filteredClients.map(client => [
      client.user?.name || client.name,
      client.user?.email || client.email,
      client.zerodhaClientId || '',
      client.capital,
      client.accessToken ? 'Connected' : 'Disconnected',
      client.tradingStatus
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(row => row.map(val => `"${String(val).replace(/"/g, '""')}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `clients_export_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', maxWidth: '100%', overflowX: 'hidden' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text-primary)', fontFamily: 'var(--font-title)' }}>
            Client Management
          </h1>
          <p style={{ color: 'var(--text-secondary)' }}>Configure API configurations, trading allocations, and active status.</p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <Button variant="secondary" onClick={handleExportToExcel} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Download size={16} /> Export Excel
          </Button>
          <Button onClick={() => setIsAddModalOpen(true)}>
            <Plus size={16} /> Add New Client
          </Button>
        </div>
      </div>

      {/* Stats Summary Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '16px' }}>
        <StatCard
          title="Total Clients"
          value={totalCount}
          subtitle="All registered accounts"
          imgSrc="/card_icon_users.png"
          variant="blue"
        />
        <StatCard
          title="Active Clients"
          value={activeCount}
          subtitle={`${Math.round((activeCount / (totalCount || 1)) * 100)}% active rate`}
          imgSrc="/card_icon_success.png"
          variant="emerald"
        />
        <StatCard
          title="Inactive Clients"
          value={inactiveCount}
          subtitle="Dormant / paused accounts"
          imgSrc="/card_icon_inactive.png"
          variant="rose"
        />
        <StatCard
          title="Total Demat"
          value={`₹${totalLiveMargin.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
          subtitle="Live client capital"
          imgSrc="/card_icon_demat.png"
          variant="cyan"
        />
        <StatCard
          title="Per Day Amount"
          value={`₹${totalPerDayAmount.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`}
          subtitle="Daily trade allocation"
          imgSrc="/card_icon_wallet.png"
          variant="purple"
        />
      </div>

      {/* Main Clients Table */}
      <Card style={{ maxWidth: '100%', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '16px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-title)' }}>
            All Active & Configured Clients ({filteredClients.length})
          </h3>
        </div>

        {/* Search and Filter Inputs Row */}
        <div style={{ 
          display: 'flex', 
          gap: '12px', 
          marginBottom: '24px', 
          alignItems: 'center',
          flexWrap: 'wrap',
          background: 'var(--bg-secondary)',
          padding: '12px 16px',
          borderRadius: '12px',
          border: '1px solid var(--border-light)'
        }}>
          {/* Search Box */}
          <div style={{ position: 'relative', flex: 1 }}>
            <Search size={16} style={{ 
              position: 'absolute', 
              left: '12px', 
              top: '50%', 
              transform: 'translateY(-50%)', 
              color: 'var(--text-subtle)' 
            }} />
            <input
              type="text"
              placeholder="Search by name, email, or client ID..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setCurrentPage(1); }}
              style={{
                width: '100%',
                padding: '8px 12px 8px 36px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                outline: 'none',
                fontSize: '13px',
                backgroundColor: '#ffffff',
              }}
            />
          </div>

          {/* Filter Dropdowns on same line */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
            <Filter size={14} /> Filters:
          </div>
          
          <select
            value={connectionFilter}
            onChange={(e) => { setConnectionFilter(e.target.value); setCurrentPage(1); }}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              outline: 'none',
              fontSize: '13px',
              background: '#ffffff',
              cursor: 'pointer',
              minWidth: '130px',
              width: 'auto'
            }}
          >
            <option value="all">All Connections</option>
            <option value="connected">Connected</option>
            <option value="disconnected">Disconnected</option>
          </select>
          
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setCurrentPage(1); }}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              outline: 'none',
              fontSize: '13px',
              background: '#ffffff',
              cursor: 'pointer',
              minWidth: '120px',
              width: 'auto'
            }}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          
          <select
            value={productTypeFilter}
            onChange={(e) => { setProductTypeFilter(e.target.value); setCurrentPage(1); }}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              outline: 'none',
              fontSize: '13px',
              background: '#ffffff',
              cursor: 'pointer',
              minWidth: '130px',
              width: 'auto'
            }}
          >
            <option value="all">All Product Types</option>
            {productTypes.map(type => (
              <option key={type.id} value={type.id}>{type.name}</option>
            ))}
          </select>

          <select
            value={capitalFilter}
            onChange={(e) => { setCapitalFilter(e.target.value); setCurrentPage(1); }}
            style={{
              padding: '8px 12px',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              outline: 'none',
              fontSize: '13px',
              background: '#ffffff',
              cursor: 'pointer',
              minWidth: '130px',
              width: 'auto'
            }}
          >
            <option value="all">All Capitals</option>
            <option value="under_50k">&lt; ₹50,000</option>
            <option value="50k_100k">₹50,000 - ₹1,00,000</option>
            <option value="above_100k">&gt; ₹1,00,000</option>
          </select>
        </div>

        <div className="table-responsive" style={{ minHeight: '380px' }}>
          <table className="table-compact">
            <thead>
              <tr>
                {[
                  { key: 'name', label: 'NAME', width: '20%', icon: User },
                  { key: 'productType', label: 'TYPE', width: '8%', icon: Tag },
                  { key: 'strategy', label: 'STRATEGY', width: '15%', icon: Lightbulb },
                  { key: 'margin', label: 'DEMAT AMOUNT', width: '14%', icon: Wallet },
                  { key: 'perDayAmount', label: 'P/D AMOUNT', width: '13%', icon: BarChart2 },
                  { key: 'session', label: 'KITE SESSION', width: '11%', icon: Zap },
                  { key: 'subscription', label: 'SUBSCRIPTION', width: '11%', icon: Crown },
                  { key: 'status', label: 'TRADE STATUS', width: '8%', icon: CheckCircle2 },
                ].map(col => {
                  const Icon = col.icon;
                  const isActive = sortKey === col.key;
                  return (
                    <th
                      key={col.key}
                      onClick={() => handleSort(col.key)}
                      style={{
                        width: col.width,
                        cursor: 'pointer',
                        userSelect: 'none',
                        transition: 'background 0.15s, color 0.15s',
                        background: isActive ? 'rgba(255,255,255,0.14)' : undefined,
                        color: '#ffffff',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', width: '100%' }}>
                        <Icon size={13} style={{ flexShrink: 0, color: '#ffffff' }} />
                        <span style={{ flex: 1, fontWeight: 700 }}>{col.label}</span>
                        <svg width="8" height="12" viewBox="0 0 8 12" fill="none" style={{ flexShrink: 0, opacity: isActive ? 1 : 0.45 }}>
                          <path d="M4 0L7 4H1L4 0Z" fill={isActive && sortDir === 'asc' ? '#ffffff' : 'rgba(255,255,255,0.5)'}/>
                          <path d="M4 12L1 8H7L4 12Z" fill={isActive && sortDir === 'desc' ? '#ffffff' : 'rgba(255,255,255,0.5)'}/>
                        </svg>
                      </span>
                    </th>
                  );
                })}
                <th style={{ width: '65px', minWidth: '65px', maxWidth: '75px', textAlign: 'center', color: '#ffffff' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
                    <Settings size={13} style={{ flexShrink: 0, color: '#ffffff' }} />
                    <span style={{ fontWeight: 700 }}>ACTION</span>
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--text-secondary)' }}>
                      <RefreshCw size={20} className="spin" style={{ marginRight: '10px' }} /> Loading clients data...
                    </div>
                  </td>
                </tr>
              ) : currentClients.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '36px', color: 'var(--text-muted)' }}>
                    No client accounts match the search or filter criteria.
                  </td>
                </tr>
              ) : (
                currentClients.map((client, clientIndex) => {
                  const isTrading = client.tradingStatus === 'active';
                  const isNearBottom = clientIndex >= Math.max(0, currentClients.length - 4);
                  return (
                    <tr key={client.id}>
                      <td style={{ fontWeight: 600 }}>
                        {(() => {
                          const rawName = (client.user?.name || client.name || '').trim();
                          const parts = rawName.split(/\s+/);
                          if (parts.length > 1) {
                            return (
                              <div style={{ display: 'flex', flexDirection: 'column', lineHeight: '1.25' }}>
                                <span>{parts[0]}</span>
                                <span>{parts.slice(1).join(' ')}</span>
                              </div>
                            );
                          }
                          return <span>{rawName || '—'}</span>;
                        })()}
                      </td>
                      <td>
                        {client.productType?.name ? (
                          <span 
                            className="badge badge-purple"
                            style={{ 
                              textTransform: 'none', 
                              fontSize: '11px',
                              padding: '4px 10px',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {client.productType.name}
                          </span>
                        ) : (
                          <span 
                            className="badge"
                            style={{ 
                              textTransform: 'none', 
                              fontSize: '11px',
                              padding: '4px 10px'
                            }}
                          >
                            None
                          </span>
                        )}
                      </td>
                      <td>
                        {client.assignments && client.assignments.length > 0 ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            {client.assignments.map((a: any, idx: number) => (
                              <span 
                                key={a.strategyId}
                                style={{ 
                                  fontSize: '11px',
                                  color: 'var(--primary)',
                                  fontWeight: 600,
                                  whiteSpace: 'nowrap'
                                }}
                              >
                                {a.strategy?.name || 'Unknown'}
                                {idx < client.assignments.length - 1 ? ',' : ''}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span 
                            className="badge"
                            style={{ 
                              textTransform: 'none', 
                              fontSize: '11px',
                              padding: '4px 10px'
                            }}
                          >
                            None
                          </span>
                        )}
                      </td>
                      <td>
                        {client.accessToken && client.liveMargin != null ? (
                          <span style={{ fontWeight: 700, color: '#10b981' }}>
                            ₹{Number(client.liveMargin).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        ) : (
                          <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>
                            N/A
                          </span>
                        )}
                      </td>
                      <td>
                        <span style={{ fontWeight: 700, color: '#8b5cf6' }}>
                          ₹{Number(client.perDayTradeAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </td>
                      <td>
                        {client.accessToken ? (
                          <span className="badge badge-green">Connected</span>
                        ) : client.zerodhaClientId ? (
                          <span className="badge badge-red">Expired</span>
                        ) : (
                          <span className="badge">Disconnected</span>
                        )}
                      </td>
                      <td>
                        {client.subscriptionStatus === 'active' ? (
                          <span className="badge badge-green">Active</span>
                        ) : client.subscriptionStatus === 'expired' ? (
                          <span className="badge badge-red">Expired</span>
                        ) : (
                          <span className="badge badge-yellow">Pending</span>
                        )}
                      </td>
                      <td>
                        <span
                          className={`badge ${isTrading ? 'badge-success' : 'badge-red'}`}
                          style={{ cursor: 'pointer' }}
                          onClick={() => toggleClientStatus(client.id, client.tradingStatus)}
                        >
                          {client.tradingStatus}
                        </span>
                      </td>
                      <td style={{ width: '50px', minWidth: '50px', maxWidth: '60px', textAlign: 'center', position: 'relative' }}>
                        <div 
                          ref={openMenuClientId === client.id ? menuContainerRef : null} 
                          style={{ position: 'relative', display: 'inline-block' }}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (openMenuClientId === client.id) {
                                setOpenMenuClientId(null);
                              } else {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const spaceBelow = window.innerHeight - rect.bottom;
                                const spaceAbove = rect.top;
                                setOpenMenuUpwards(spaceBelow < 260 && spaceAbove > spaceBelow);
                                setOpenMenuClientId(client.id);
                              }
                            }}
                            className="client-action-menu-btn"
                            style={{
                              background: openMenuClientId === client.id ? 'var(--bg-secondary, rgba(0,0,0,0.06))' : 'none',
                              border: '1px solid',
                              borderColor: openMenuClientId === client.id ? 'var(--border-color, #cbd5e1)' : 'transparent',
                              borderRadius: '8px',
                              padding: '6px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: openMenuClientId === client.id ? 'var(--primary, #6366f1)' : 'var(--text-secondary, #64748b)',
                              transition: 'all 0.15s ease',
                            }}
                            title="Actions"
                          >
                            <MoreVertical size={18} />
                          </button>

                          {openMenuClientId === client.id && (
                            <div
                              className="client-action-dropdown"
                              style={{
                                position: 'absolute',
                                right: 0,
                                ...((openMenuUpwards || isNearBottom) ? { bottom: '100%', marginBottom: '6px' } : { top: '100%', marginTop: '6px' }),
                                minWidth: '220px',
                                maxHeight: 'calc(100vh - 80px)',
                                overflowY: 'auto',
                                background: 'var(--surface, #ffffff)',
                                border: '1px solid var(--border-color, #e2e8f0)',
                                borderRadius: '10px',
                                boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
                                zIndex: 9999,
                                padding: '6px',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '2px',
                                textAlign: 'left',
                              }}
                            >
                              {client.zerodhaApiKey ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuClientId(null);
                                    handleKiteLoginClick(client);
                                  }}
                                  className="client-action-dropdown-item"
                                >
                                  <ExternalLink size={15} style={{ color: '#ff5722', flexShrink: 0 }} />
                                  <span>Login to Kite</span>
                                </button>
                              ) : (
                                <div
                                  className="client-action-dropdown-item"
                                  style={{ opacity: 0.5, cursor: 'not-allowed' }}
                                  title="Zerodha API Key not configured"
                                >
                                  <ExternalLink size={15} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                                  <span>Login to Kite <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>(No API Key)</span></span>
                                </div>
                              )}

                              <Link
                                href={`/admin/clients/${client.id}/performance`}
                                onClick={() => setOpenMenuClientId(null)}
                                className="client-action-dropdown-item"
                              >
                                <TrendingUp size={15} style={{ color: 'var(--accent, #6366f1)', flexShrink: 0 }} />
                                <span>Performance Curve</span>
                              </Link>

                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuClientId(null);
                                  window.open(`/clients?impersonate=${client.user?.userId || client.id}`, '_blank');
                                }}
                                className="client-action-dropdown-item"
                              >
                                <LogIn size={15} style={{ color: 'var(--success, #10b981)', flexShrink: 0 }} />
                                <span>Login as Client</span>
                              </button>

                              <Link
                                href={`/admin/clients/${client.id}`}
                                onClick={() => setOpenMenuClientId(null)}
                                className="client-action-dropdown-item"
                              >
                                <Eye size={15} style={{ color: 'var(--primary, #3b82f6)', flexShrink: 0 }} />
                                <span>View / Edit Details</span>
                              </Link>

                              <div style={{ height: '1px', background: 'var(--border-color, #e2e8f0)', margin: '4px 0' }} />

                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuClientId(null);
                                  setDeleteConfirmModal({ isOpen: true, id: client.id, name: client.user?.name || client.name });
                                }}
                                className="client-action-dropdown-item danger"
                              >
                                <Trash2 size={15} style={{ color: 'var(--danger, #ef4444)', flexShrink: 0 }} />
                                <span>Delete Client</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Container */}
        {filteredClients.length > 0 && (
          <div className="pagination-container">
            <div className="pagination-info">
              Showing <span style={{ fontWeight: 600 }}>{indexOfFirstItem + 1}</span> to{' '}
              <span style={{ fontWeight: 600 }}>{Math.min(indexOfLastItem, filteredClients.length)}</span> of{' '}
              <span style={{ fontWeight: 600 }}>{filteredClients.length}</span> clients
            </div>
            
            <div className="pagination-controls">
              {/* Rows Per Page Selector */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginRight: '16px' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Rows per page:</span>
                <select
                  value={itemsPerPage}
                  onChange={(e) => {
                    setItemsPerPage(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  style={{
                    padding: '4px 8px',
                    borderRadius: '6px',
                    border: '1px solid var(--border-light)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-body)',
                    fontSize: '12px',
                    width: 'auto',
                    outline: 'none',
                    cursor: 'pointer'
                  }}
                >
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value={200}>200</option>
                  <option value={500}>500</option>
                </select>
              </div>

              <button
                className="pagination-btn"
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={activePage === 1}
                title="Previous Page"
              >
                <ChevronLeft size={16} />
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                if (
                  totalPages > 7 &&
                  pageNum !== 1 &&
                  pageNum !== totalPages &&
                  Math.abs(pageNum - activePage) > 1
                ) {
                  if (pageNum === 2 && activePage > 3) {
                    return <span key="ellipsis-start" style={{ padding: '0 4px', color: 'var(--text-muted)' }}>...</span>;
                  }
                  if (pageNum === totalPages - 1 && activePage < totalPages - 2) {
                    return <span key="ellipsis-end" style={{ padding: '0 4px', color: 'var(--text-muted)' }}>...</span>;
                  }
                  return null;
                }

                return (
                  <button
                    key={pageNum}
                    className={`pagination-btn ${activePage === pageNum ? 'active' : ''}`}
                    onClick={() => setCurrentPage(pageNum)}
                  >
                    {pageNum}
                  </button>
                );
              })}

              <button
                className="pagination-btn"
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={activePage === totalPages}
                title="Next Page"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </Card>

      {/* Add Client Modal */}
      <Modal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} title="Add New Client">
        <form onSubmit={handleAddClient} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }} autoComplete="off">
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Client Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter Full Name"
              autoComplete="off"
              readOnly={!focusedFields['name']}
              onFocus={() => setFocusedFields(prev => ({ ...prev, name: true }))}
              onBlur={() => setFocusedFields(prev => ({ ...prev, name: false }))}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter Email Address"
              autoComplete="off"
              readOnly={!focusedFields['email']}
              onFocus={() => setFocusedFields(prev => ({ ...prev, email: true }))}
              onBlur={() => setFocusedFields(prev => ({ ...prev, email: false }))}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Mobile Number</label>
            <input
              type="tel"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="Enter 10-digit Mobile Number"
              autoComplete="off"
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Zerodha Client ID</label>
            <input
              type="text"
              required
              value={zerodhaClientId}
              onChange={(e) => setZerodhaClientId(e.target.value)}
              placeholder="Enter Client ID"
              autoComplete="off"
              readOnly={!focusedFields['zerodhaClientId']}
              onFocus={() => setFocusedFields(prev => ({ ...prev, zerodhaClientId: true }))}
              onBlur={() => setFocusedFields(prev => ({ ...prev, zerodhaClientId: false }))}
            />
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '4px', display: 'block' }}>
              * Client login User ID & Password will be automatically generated.
            </span>
          </div>

          <div className="form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Kite API Key (Client Specific)</label>
              <input
                type="text"
                value={zerodhaApiKey}
                onChange={(e) => setZerodhaApiKey(e.target.value)}
                placeholder="Enter Client API Key"
                autoComplete="off"
                readOnly={!focusedFields['zerodhaApiKey']}
                onFocus={() => setFocusedFields(prev => ({ ...prev, zerodhaApiKey: true }))}
                onBlur={() => setFocusedFields(prev => ({ ...prev, zerodhaApiKey: false }))}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Kite API Secret (Client Specific)</label>
              <input
                type="text"
                value={zerodhaApiSecret}
                onChange={(e) => setZerodhaApiSecret(e.target.value)}
                placeholder="Enter Client API Secret"
                autoComplete="off"
                readOnly={!focusedFields['zerodhaApiSecret']}
                onFocus={() => setFocusedFields(prev => ({ ...prev, zerodhaApiSecret: true }))}
                onBlur={() => setFocusedFields(prev => ({ ...prev, zerodhaApiSecret: false }))}
              />
            </div>
          </div>

          <div className="form-grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Zerodha Password</label>
              <input
                type="password"
                value={zerodhaPassword}
                onChange={(e) => setZerodhaPassword(e.target.value)}
                placeholder="Enter Password"
                autoComplete="new-password"
                readOnly={!focusedFields['zerodhaPassword']}
                onFocus={() => setFocusedFields(prev => ({ ...prev, zerodhaPassword: true }))}
                onBlur={() => setFocusedFields(prev => ({ ...prev, zerodhaPassword: false }))}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Zerodha TOTP Secret</label>
              <input
                type="text"
                value={zerodhaTotpSecret}
                onChange={(e) => setZerodhaTotpSecret(e.target.value)}
                placeholder="Enter TOTP Secret Key"
                autoComplete="off"
                readOnly={!focusedFields['zerodhaTotpSecret']}
                onFocus={() => setFocusedFields(prev => ({ ...prev, zerodhaTotpSecret: true }))}
                onBlur={() => setFocusedFields(prev => ({ ...prev, zerodhaTotpSecret: false }))}
              />
            </div>
          </div>

          {/* Dedicated Static IP Whitelist Card */}
          <div style={{
            padding: '12px 14px',
            borderRadius: '10px',
            backgroundColor: 'rgba(14, 165, 233, 0.06)',
            border: '1px solid rgba(14, 165, 233, 0.2)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary)' }}>
                🔒 Client Dedicated Static IP (Permanent / Fixed)
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {serverIp && (
                  <button
                    type="button"
                    onClick={() => {
                      setDedicatedIp(serverIp);
                    }}
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: '6px',
                      backgroundColor: 'var(--surface)',
                      color: 'var(--primary)',
                      border: '1px solid var(--border-light)',
                      cursor: 'pointer'
                    }}
                  >
                    Use Server IP ({serverIp})
                  </button>
                )}
                {dedicatedIp && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(dedicatedIp);
                      setCopiedIp(true);
                      setTimeout(() => setCopiedIp(false), 2000);
                    }}
                    style={{
                      fontSize: '11px',
                      fontWeight: 600,
                      padding: '3px 8px',
                      borderRadius: '6px',
                      backgroundColor: copiedIp ? '#10b981' : 'var(--primary)',
                      color: 'white',
                      border: 'none',
                      cursor: 'pointer'
                    }}
                  >
                    {copiedIp ? '✓ Copied' : '📋 Copy IP'}
                  </button>
                )}
              </div>
            </div>
            <input
              type="text"
              value={dedicatedIp}
              onChange={(e) => setDedicatedIp(e.target.value)}
              placeholder={serverIp ? `Enter client unique IP (e.g. 185.220.101.5)` : "Enter unique static IP"}
              autoComplete="off"
              style={{
                fontSize: '12.5px',
                fontWeight: 600,
                fontFamily: 'monospace',
                backgroundColor: 'var(--bg-white)',
                color: isModalDuplicateIp ? '#ef4444' : 'var(--text-heading)',
                borderColor: isModalDuplicateIp ? '#ef4444' : undefined
              }}
            />
            {isModalDuplicateIp && (
              <div style={{
                marginTop: '4px',
                padding: '6px 10px',
                borderRadius: '6px',
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#ef4444',
                fontSize: '11px',
                fontWeight: 600
              }}>
                ⚠️ <strong>Duplicate Static IP!</strong> IP <code>{dedicatedIp.trim()}</code> is already assigned to client <strong>{modalDuplicateClientName}</strong>.
              </div>
            )}

            <div style={{ marginTop: '6px' }}>
              <label style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '4px', display: 'block' }}>
                Proxy Server URL (Optional)
              </label>
              <input
                type="text"
                value={proxyUrl}
                onChange={(e) => setProxyUrl(e.target.value)}
                placeholder="e.g. http://username:password@185.220.101.5:8080"
                autoComplete="off"
                style={{
                  fontSize: '12px',
                  fontFamily: 'monospace',
                  backgroundColor: 'var(--bg-white)',
                  color: 'var(--text-heading)'
                }}
              />
            </div>

            <span style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: '1.4' }}>
              Assign a <strong>unique static IP or Proxy URL</strong> for this client. Add IP to client's <strong>developers.kite.trade</strong> -&gt; Profile -&gt; <strong>IP Whitelist</strong>.
            </span>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Allocated Capital (INR)</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <input
                type="number"
                required
                value={capital}
                onChange={(e) => setCapital(e.target.value)}
                placeholder="Enter -1 for Live Balance"
                autoComplete="off"
                readOnly={!focusedFields['capital']}
                onFocus={() => setFocusedFields(prev => ({ ...prev, capital: true }))}
                onBlur={() => setFocusedFields(prev => ({ ...prev, capital: false }))}
                style={{ flex: 1, border: capital === '-1' ? '1px solid rgba(16,185,129,0.3)' : undefined, color: capital === '-1' ? '#10b981' : undefined }}
              />
              {capital === '-1' && (
                <span style={{ color: '#10b981', fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap' }}>Live Balance</span>
              )}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Select Strategy</label>
            <select
              value={selectedStrategyId}
              onChange={(e) => setSelectedStrategyId(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                outline: 'none',
                fontSize: '13px',
                backgroundColor: 'var(--bg-white)',
                color: 'var(--text-heading)',
                cursor: 'pointer'
              }}
            >
              <option value="">Select a Strategy (Optional)</option>
              {strategies.map((strat) => (
                <option key={strat.id} value={strat.id}>
                  {strat.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>Select Product Type</label>
            <select
              value={selectedProductTypeId}
              onChange={(e) => setSelectedProductTypeId(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                outline: 'none',
                fontSize: '13px',
                backgroundColor: 'var(--bg-white)',
                color: 'var(--text-heading)',
                cursor: 'pointer'
              }}
            >
              <option value="">Select Product Type (Optional)</option>
              {productTypes.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
            <Button type="button" variant="secondary" onClick={() => setIsAddModalOpen(false)}>Cancel</Button>
            <Button type="submit">Create Client</Button>
          </div>
        </form>
      </Modal>

      {/* Credentials Show Modal */}
      <Modal isOpen={!!generatedCreds} onClose={() => setGeneratedCreds(null)} title="Client Credentials Generated">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '10px 0' }}>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
            Client account has been successfully created. Share these credentials with the client so they can log in to their dashboard panel:
          </p>
          <div style={{ padding: '16px', borderRadius: '12px', backgroundColor: 'var(--surface)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>Login User ID</span>
              <code style={{ display: 'block', backgroundColor: 'var(--surface)', padding: '8px 12px', borderRadius: '6px', fontSize: '14px', fontWeight: 600, color: 'var(--text-heading)', border: '1px solid var(--border)' }}>
                {generatedCreds?.userId}
              </code>
            </div>
            <div>
              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase', display: 'block', marginBottom: '4px' }}>Password</span>
              <code style={{ display: 'block', backgroundColor: 'var(--surface)', padding: '8px 12px', borderRadius: '6px', fontSize: '14px', fontWeight: 600, color: 'var(--text-heading)', border: '1px solid var(--border)' }}>
                {generatedCreds?.password}
              </code>
            </div>
          </div>
          <Button onClick={() => setGeneratedCreds(null)} style={{ marginTop: '8px' }}>
            Close & Continue
          </Button>
        </div>
      </Modal>
      {/* Confirm Status Change Modal */}
      <Modal 
        isOpen={!!confirmModal?.isOpen} 
        onClose={() => setConfirmModal(null)} 
        title="Confirm Status Change"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '10px 0' }}>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
            Are you sure you want to change the trading status of this client to <strong style={{ textTransform: 'uppercase', color: 'var(--text-heading)' }}>{confirmModal?.nextStatus}</strong>?
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
            <Button variant="secondary" onClick={() => setConfirmModal(null)}>Cancel</Button>
            <Button 
              onClick={async () => {
                if (confirmModal) {
                  await updateClient(confirmModal.id, { tradingStatus: confirmModal.nextStatus });
                  setConfirmModal(null);
                }
              }}
            >
              Yes, Change Status
            </Button>
          </div>
        </div>
      </Modal>
      {/* Confirm Delete Client Modal */}
      <Modal 
        isOpen={!!deleteConfirmModal?.isOpen} 
        onClose={() => setDeleteConfirmModal(null)} 
        title="Delete Client Account"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '10px 0' }}>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
            Are you sure you want to permanently delete client <strong style={{ color: 'var(--text-heading)' }}>{deleteConfirmModal?.name}</strong>? This action is permanent and cannot be undone. All client trades and configuration will be deleted.
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '12px' }}>
            <Button variant="secondary" onClick={() => setDeleteConfirmModal(null)}>Cancel</Button>
            <Button 
              onClick={async () => {
                if (deleteConfirmModal) {
                  await deleteClient(deleteConfirmModal.id);
                  setDeleteConfirmModal(null);
                }
              }}
              style={{ backgroundColor: 'var(--danger)', color: 'white' }}
            >
              Yes, Delete Client
            </Button>
          </div>
        </div>
      </Modal>

      {/* Credentials Copy & Login Modal */}
      <Modal 
        isOpen={!!credentialsModal?.isOpen} 
        onClose={() => {
          setCredentialsModal(null);
          setShowPassword(false);
          setCopiedField(null);
        }} 
        title="Zerodha Account Credentials"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', padding: '10px 0' }}>
          <p style={{ fontSize: '14px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
            Kite Credentials for <strong style={{ color: 'var(--text-heading)' }}>{credentialsModal?.client?.user?.name || credentialsModal?.client?.name}</strong>:
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* User ID Field */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Zerodha Client ID
                </span>
                {copiedField === 'userId' && (
                  <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 500 }}>Copied!</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <code style={{ flex: 1, display: 'block', backgroundColor: 'var(--surface)', padding: '10px 14px', borderRadius: '8px', fontSize: '14px', fontWeight: 600, color: 'var(--text-heading)', border: '1px solid var(--border)', fontFamily: 'monospace' }}>
                  {credentialsModal?.client?.zerodhaClientId || '--'}
                </code>
                <Button 
                  variant="secondary"
                  onClick={() => handleCopy(credentialsModal?.client?.zerodhaClientId || '', 'userId')}
                  style={{ padding: '0 16px', fontSize: '12px', height: '40px' }}
                >
                  Copy
                </Button>
              </div>
            </div>
 
            {/* Password Field */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                  Zerodha Password
                </span>
                {copiedField === 'password' && (
                  <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 500 }}>Copied!</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <input 
                    type={showPassword ? 'text' : 'password'}
                    readOnly
                    value={credentialsModal?.client?.zerodhaPassword || ''}
                    style={{ width: '100%', display: 'block', backgroundColor: 'var(--surface)', padding: '10px 40px 10px 14px', borderRadius: '8px', fontSize: '14px', fontWeight: 600, color: 'var(--text-heading)', border: '1px solid var(--border)', fontFamily: 'monospace', outline: 'none' }}
                  />
                  <button 
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: 0 }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <Button 
                  variant="secondary"
                  onClick={() => handleCopy(credentialsModal?.client?.zerodhaPassword || '', 'password')}
                  style={{ padding: '0 16px', fontSize: '12px', height: '40px' }}
                >
                  Copy
                </Button>
              </div>
            </div>
 
            {/* TOTP Field */}
            {credentialsModal?.client?.zerodhaTotpSecret && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    Real-time TOTP Code
                  </span>
                  {credentialsModal.totpRemaining !== undefined && (
                    <span style={{ 
                      fontSize: '10px', 
                      fontWeight: 600,
                      backgroundColor: credentialsModal.totpRemaining <= 5 ? 'rgba(239, 68, 68, 0.1)' : 'rgba(16, 185, 129, 0.1)', 
                      color: credentialsModal.totpRemaining <= 5 ? '#ef4444' : '#10b981', 
                      padding: '2px 6px',
                      borderRadius: '12px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      <span className="pulsing-dot" style={{
                        width: '5px',
                        height: '5px',
                        borderRadius: '50%',
                        backgroundColor: credentialsModal.totpRemaining <= 5 ? '#ef4444' : '#10b981',
                        display: 'inline-block'
                      }} />
                      {credentialsModal.totpRemaining}s left
                    </span>
                  )}
                  {copiedField === 'totp' && (
                    <span style={{ fontSize: '11px', color: '#10b981', fontWeight: 500 }}>Copied!</span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <code style={{ flex: 1, display: 'block', backgroundColor: 'var(--surface)', padding: '10px 14px', borderRadius: '8px', fontSize: '18px', fontWeight: 700, color: '#ff5722', border: '1px solid var(--border)', fontFamily: 'monospace', letterSpacing: '2px', textAlign: 'center' }}>
                    {credentialsModal.totpCode || 'Loading...'}
                  </code>
                  <Button 
                    variant="secondary"
                    onClick={() => handleCopy(credentialsModal.totpCode || '', 'totp')}
                    disabled={!credentialsModal.totpCode}
                    style={{ padding: '0 16px', fontSize: '12px', height: '40px' }}
                  >
                    Copy
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '12px' }}>
            <Button 
              variant="secondary" 
              onClick={() => {
                setCredentialsModal(null);
                setShowPassword(false);
                setCopiedField(null);
              }}
            >
              Close
            </Button>
            {!credentialsModal?.client?.accessToken ? (
              <Button
                onClick={() => credentialsModal?.client && handleConnectZerodha(credentialsModal.client)}
                disabled={isConnectingId === credentialsModal?.client?.id}
                style={{
                  background: 'linear-gradient(135deg, var(--accent) 0%, var(--accent-dark) 100%)',
                  color: 'white',
                  borderRadius: '8px',
                  padding: '10px 20px',
                  fontWeight: 600,
                  fontSize: '14px',
                  cursor: 'pointer',
                  boxShadow: 'var(--shadow-green)',
                  border: 'none'
                }}
              >
                {isConnectingId === credentialsModal?.client?.id ? 'Connecting...' : 'Connect Zerodha'}
              </Button>
            ) : (
              <Button
                variant="danger"
                disabled={isDisconnectingId === credentialsModal?.client?.id}
                onClick={() => credentialsModal?.client && handleDisconnectZerodha(credentialsModal.client)}
                style={{
                  borderRadius: '8px',
                  padding: '10px 20px',
                  fontWeight: 600,
                  fontSize: '14px',
                  cursor: 'pointer'
                }}
              >
                {isDisconnectingId === credentialsModal?.client?.id ? 'Disconnecting...' : 'Disconnect Zerodha'}
              </Button>
            )}
          </div>
        </div>
      </Modal>
      <style>{`
        @media (max-width: 768px) {
          .form-grid-2 { grid-template-columns: 1fr !important; }
        }
        .table-compact th, .table-compact td {
          padding: 8px 12px !important;
        }
        .table-compact th {
          font-size: 11px !important;
        }
        .table-compact td {
          font-size: 13.5px !important;
        }
        .client-action-menu-btn:hover {
          background-color: var(--bg-secondary, rgba(0, 0, 0, 0.06)) !important;
          color: var(--text-primary) !important;
        }
        .client-action-dropdown-item {
          display: flex;
          align-items: center;
          gap: 10px;
          width: 100%;
          padding: 8px 12px;
          font-size: 13px;
          font-weight: 500;
          color: var(--text-primary, #1e293b);
          background: none;
          border: none;
          border-radius: 6px;
          text-align: left;
          cursor: pointer;
          text-decoration: none;
          transition: background-color 0.15s ease, color 0.15s ease;
          box-sizing: border-box;
          user-select: none;
        }
        .client-action-dropdown-item:hover {
          background-color: var(--bg-secondary, rgba(0, 0, 0, 0.06));
        }
        .client-action-dropdown-item.danger {
          color: var(--danger, #ef4444);
        }
        .client-action-dropdown-item.danger:hover {
          background-color: rgba(239, 68, 68, 0.1);
        }
      `}</style>
    </div>
  );
}
