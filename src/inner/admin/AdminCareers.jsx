import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Helmet } from 'react-helmet-async';
import { Link, useLocation } from 'react-router-dom';
import { Modal } from 'react-bootstrap';
import './AdminCareers.css';

const TOKEN_KEY = 'vrm_admin_token';
const USER_KEY = 'vrm_admin_user_data';

// Basic HTML sanitization for rich text description
function sanitizeHtml(html) {
    if (!html) return '';
    return html
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
        .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
        .replace(/on\w+="[^"]*"/gi, '')
        .replace(/on\w+='[^']*'/gi, '')
        .replace(/javascript:[^"']*/gi, '');
}

// Format ISO timestamp to relative time ("2m ago", "1h ago", etc.)
function formatRelativeTime(isoString) {
    if (!isoString) return '';
    try {
        const date = new Date(isoString);
        const now = new Date();
        const diffSec = Math.floor((now - date) / 1000);
        if (diffSec < 60) return 'Just now';
        const diffMin = Math.floor(diffSec / 60);
        if (diffMin < 60) return `${diffMin}m ago`;
        const diffHour = Math.floor(diffMin / 60);
        if (diffHour < 24) return `${diffHour}h ago`;
        const diffDay = Math.floor(diffHour / 24);
        if (diffDay < 7) return `${diffDay}d ago`;
        return date.toLocaleDateString();
    } catch (_) {
        return '';
    }
}

function dedupeSuggestions(...lists) {
    const seen = new Map();
    for (const list of lists) {
        if (!Array.isArray(list)) continue;
        for (const raw of list) {
            const val = String(raw || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
            if (!val) continue;
            const key = val.toLowerCase();
            if (!seen.has(key)) {
                seen.set(key, val);
            }
        }
    }
    return Array.from(seen.values());
}

function ComboBox({
    value,
    onChange,
    suggestions = [],
    placeholder = 'Select or type...',
    required = false,
    maxLength = 60,
    inputClassName = 'form-control',
    ariaLabel
}) {
    const [open, setOpen] = useState(false);
    const wrapRef = useRef(null);

    useEffect(() => {
        const handleOutside = (e) => {
            if (wrapRef.current && !wrapRef.current.contains(e.target)) {
                setOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutside);
        return () => document.removeEventListener('mousedown', handleOutside);
    }, []);

    const trimmedQuery = String(value || '').trim().toLowerCase();
    const filtered = trimmedQuery
        ? suggestions.filter(s => s.toLowerCase().includes(trimmedQuery))
        : suggestions;
    const displayList = filtered.length > 0 ? filtered : suggestions;

    return (
        <div className="vrm-combobox-wrap" ref={wrapRef}>
            <div className="vrm-combobox-input-row">
                <input
                    type="text"
                    className={`${inputClassName} vrm-combobox-input`}
                    value={value}
                    placeholder={placeholder}
                    required={required}
                    maxLength={maxLength}
                    aria-label={ariaLabel}
                    autoComplete="off"
                    onFocus={() => setOpen(true)}
                    onClick={() => setOpen(true)}
                    onChange={(e) => {
                        onChange(e.target.value.slice(0, maxLength));
                        setOpen(true);
                    }}
                    onBlur={() => {
                        const trimmed = String(value || '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
                        if (trimmed !== value) onChange(trimmed);
                    }}
                />
                <span
                    className="vrm-combobox-chevron"
                    onMouseDown={(e) => {
                        e.preventDefault();
                        setOpen(prev => !prev);
                    }}
                    aria-hidden="true"
                >
                    <i className={`fas fa-chevron-${open ? 'up' : 'down'}`}></i>
                </span>
            </div>
            {open && displayList.length > 0 && (
                <div className="vrm-combobox-menu" role="listbox">
                    {displayList.map((opt) => (
                        <div
                            key={opt}
                            role="option"
                            aria-selected={String(value || '').trim().toLowerCase() === opt.toLowerCase()}
                            className={`vrm-combobox-option ${String(value || '').trim().toLowerCase() === opt.toLowerCase() ? 'active' : ''}`}
                            onMouseDown={(e) => {
                                e.preventDefault();
                                onChange(opt);
                                setOpen(false);
                            }}
                        >
                            {opt}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

function AdminCareers() {
    const location = useLocation();
    const searchInputRef = useRef(null);

    // Check if on reset-password view
    const isResetPasswordPath = location.pathname.includes('/admin/reset-password');
    const searchParams = new URLSearchParams(location.search);
    const resetTokenParam = searchParams.get('token') || '';

    // Auth State
    const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || '');
    const [currentUser, setCurrentUser] = useState(() => {
        try {
            const saved = sessionStorage.getItem(USER_KEY) || localStorage.getItem(USER_KEY);
            return saved ? JSON.parse(saved) : null;
        } catch (e) {
            return null;
        }
    });
    const [isAuthenticated, setIsAuthenticated] = useState(false);
    const [authChecking, setAuthChecking] = useState(true);

    // Mobile Sidebar Drawer
    const [sidebarOpen, setSidebarOpen] = useState(false);

    // Active Navigation Tab: 'dashboard' | 'jobs' | 'applications' | 'gallery' | 'admins'
    const [activeTab, setActiveTab] = useState('dashboard');

    // Global Search & Shortcut State
    const [globalSearch, setGlobalSearch] = useState('');

    // User Profile Dropdown State
    const [showUserDropdown, setShowUserDropdown] = useState(false);

    // Dashboard Recent Activity State
    const [recentActivity, setRecentActivity] = useState([]);
    const [isLoadingActivity, setIsLoadingActivity] = useState(false);

    // Dashboard Live Website Status State
    const [liveStatus, setLiveStatus] = useState({
        isLive: true,
        latency: null,
        lastChecked: null,
        checking: false
    });

    // Dashboard Post a Job State
    const [dashJobTitle, setDashJobTitle] = useState('');
    const [dashJobDept, setDashJobDept] = useState('Engineering');
    const [dashJobLocation, setDashJobLocation] = useState('Bengaluru');
    const [dashJobType, setDashJobType] = useState('Full-time');
    const [dashJobTypeSchema, setDashJobTypeSchema] = useState('FULL_TIME');
    const [dashJobExperience, setDashJobExperience] = useState('Fresher');
    const [dashSalaryMin, setDashSalaryMin] = useState('');
    const [dashSalaryMax, setDashSalaryMax] = useState('');
    const [dashSalaryCurrency, setDashSalaryCurrency] = useState('INR');
    const [dashSalaryUnit, setDashSalaryUnit] = useState('YEAR');
    const [dashShowSalary, setDashShowSalary] = useState(false);
    const [dashJobDesc, setDashJobDesc] = useState('');
    const [dashRequirements, setDashRequirements] = useState([]);
    const [dashReqInput, setDashReqInput] = useState('');
    const [isSavingDashJob, setIsSavingDashJob] = useState(false);
    const [dashJobMsg, setDashJobMsg] = useState({ type: '', text: '' });
    const dashEditorRef = useRef(null);

    // Dashboard Life at VRM Upload State
    const [dashUploadFiles, setDashUploadFiles] = useState([]);
    const [dashCategory, setDashCategory] = useState('Team Event');
    const [dashEventDate, setDashEventDate] = useState(() => new Date().toISOString().split('T')[0]);
    const [dashAltText, setDashAltText] = useState('');
    const [dashCaption, setDashCaption] = useState('');
    const [isDraggingFiles, setIsDraggingFiles] = useState(false);
    const [isUploadingDashPhotos, setIsUploadingDashPhotos] = useState(false);
    const [dashUploadProgress, setDashUploadProgress] = useState({ current: 0, total: 0, message: '' });
    const [dashUploadMsg, setDashUploadMsg] = useState({ type: '', text: '' });
    const [dashBulkCaption, setDashBulkCaption] = useState('');
    const [dashBulkAltText, setDashBulkAltText] = useState('');
    const [dashBulkOverwrite, setDashBulkOverwrite] = useState(false);
    const dashFileInputRef = useRef(null);

    // Login Form State
    const [loginUser, setLoginUser] = useState('');
    const [loginPass, setLoginPass] = useState('');
    const [rememberMe, setRememberMe] = useState(true);
    const [loginError, setLoginError] = useState('');
    const [isLoggingIn, setIsLoggingIn] = useState(false);
    const [showLoginPassword, setShowLoginPassword] = useState(false);

    // Forgot Password State
    const [showForgotPassword, setShowForgotPassword] = useState(false);
    const [forgotIdentifier, setForgotIdentifier] = useState('');
    const [forgotStatus, setForgotStatus] = useState({ type: '', message: '' });
    const [isSendingForgot, setIsSendingForgot] = useState(false);

    // Reset Password Form State
    const [resetToken, setResetToken] = useState(resetTokenParam);
    const [resetNewPass, setResetNewPass] = useState('');
    const [resetConfirmPass, setResetConfirmPass] = useState('');
    const [resetStatus, setResetStatus] = useState({ type: '', message: '' });
    const [isResetting, setIsResetting] = useState(false);
    const [showResetNewPassword, setShowResetNewPassword] = useState(false);
    const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);

    // Change Password Modal State
    const [showChangePassModal, setShowChangePassModal] = useState(false);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [changePassStatus, setChangePassStatus] = useState({ type: '', message: '' });
    const [isChangingPass, setIsChangingPass] = useState(false);

    // Jobs State
    const [jobs, setJobs] = useState([]);
    const [isLoadingJobs, setIsLoadingJobs] = useState(false);
    const [jobFilterStatus, setJobFilterStatus] = useState('all');
    const [showEditJobModal, setShowEditJobModal] = useState(false);
    const [editingJobId, setEditingJobId] = useState(null);
    const [isSavingJob, setIsSavingJob] = useState(false);
    const [jobFormError, setJobFormError] = useState('');
    const [jobToDelete, setJobToDelete] = useState(null);
    const [isDeletingJob, setIsDeletingJob] = useState(false);

    // Job Form Fields
    const [formTitle, setFormTitle] = useState('');
    const [formSlug, setFormSlug] = useState('');
    const [formDepartment, setFormDepartment] = useState('Engineering');
    const [formLocation, setFormLocation] = useState('Bengaluru');
    const [formEmploymentType, setFormEmploymentType] = useState('Full-time');
    const [formEmploymentTypeSchema, setFormEmploymentTypeSchema] = useState('FULL_TIME');
    const [formExperience, setFormExperience] = useState('2-4 Years');
    const [formSalaryMin, setFormSalaryMin] = useState('');
    const [formSalaryMax, setFormSalaryMax] = useState('');
    const [formSalaryCurrency, setFormSalaryCurrency] = useState('INR');
    const [formSalaryUnit, setFormSalaryUnit] = useState('YEAR');
    const [formShowSalary, setFormShowSalary] = useState(false);
    const [formShortDesc, setFormShortDesc] = useState('');
    const [formResponsibilities, setFormResponsibilities] = useState('');
    const [formRequirements, setFormRequirements] = useState('');
    const [formJobStatus, setFormJobStatus] = useState('draft');
    const [formApplyEmail] = useState('contactus@vrmaitechnology.com');
    const shortDescRef = useRef(null);
    const responsibilitiesRef = useRef(null);
    const requirementsRef = useRef(null);

    const autoGrowTextarea = useCallback((el) => {
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
    }, []);
    const [formApplyLink, setFormApplyLink] = useState('');

    // Applications State
    const [applications, setApplications] = useState([]);
    const [isLoadingApps, setIsLoadingApps] = useState(false);
    const [appFilterStatus, setAppFilterStatus] = useState('all');
    const [selectedApp, setSelectedApp] = useState(null);
    const [appToDelete, setAppToDelete] = useState(null);
    const [isDeletingApp, setIsDeletingApp] = useState(false);
    const [downloadingAppId, setDownloadingAppId] = useState(null);
    const [resumeToast, setResumeToast] = useState(null);

    // Gallery State (Life at VRM)
    const [gallery, setGallery] = useState([]);
    const [isLoadingGallery, setIsLoadingGallery] = useState(false);
    const [gallerySubTab, setGallerySubTab] = useState('all'); // 'all' | 'approvals' | 'published' | 'hidden'
    const [galleryCategoryFilter, setGalleryCategoryFilter] = useState('all');
    const [galleryDateFilter, setGalleryDateFilter] = useState('all');
    const [galleryViewMode, setGalleryViewMode] = useState('list'); // 'list' | 'grid'
    const [selectedPhotoIds, setSelectedPhotoIds] = useState(new Set());

    // Gallery Modals
    const [showUploadModal, setShowUploadModal] = useState(false);
    const [editingPhoto, setEditingPhoto] = useState(null);
    const [photoToDelete, setPhotoToDelete] = useState(null);
    const [isDeletingPhoto, setIsDeletingPhoto] = useState(false);
    const [isSavingPhoto, setIsSavingPhoto] = useState(false);
    const [galleryFormError, setGalleryFormError] = useState('');

    // Gallery Form Fields
    const [photoFile, setPhotoFile] = useState(null);
    const [photoPreview, setPhotoPreview] = useState('');
    const [photoCaption, setPhotoCaption] = useState('');
    const [photoCategory, setPhotoCategory] = useState('Fun Friday');
    const [photoEvent, setPhotoEvent] = useState('');
    const [photoEventDate, setPhotoEventDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [photoAltText, setPhotoAltText] = useState('');
    const [photoStatus, setPhotoStatus] = useState('hidden'); // Default Hidden/Pending on upload as per spec
    const [uploadBatchFiles, setUploadBatchFiles] = useState([]);
    const [isDraggingModalFiles, setIsDraggingModalFiles] = useState(false);
    const [uploadBatchSummary, setUploadBatchSummary] = useState(null);
    const [modalBulkCaption, setModalBulkCaption] = useState('');
    const [modalBulkAltText, setModalBulkAltText] = useState('');
    const [modalBulkOverwrite, setModalBulkOverwrite] = useState(false);
    const modalFileInputRef = useRef(null);

    // Admin Users State (Superadmin only)
    const [adminUsers, setAdminUsers] = useState([]);
    const [isLoadingAdmins, setIsLoadingAdmins] = useState(false);
    const [showAddAdminModal, setShowAddAdminModal] = useState(false);
    const [editingAdmin, setEditingAdmin] = useState(null);
    const [adminToDelete, setAdminToDelete] = useState(null);
    const [isSavingAdmin, setIsSavingAdmin] = useState(false);
    const [isDeletingAdmin, setIsDeletingAdmin] = useState(false);
    const [adminFormError, setAdminFormError] = useState('');

    // Generated Temp Password Modal
    const [tempPasswordModal, setTempPasswordModal] = useState({ show: false, username: '', password: '', message: '' });
    const [copySuccess, setCopySuccess] = useState(false);

    // Admin Form Fields
    const [adminFormUsername, setAdminFormUsername] = useState('');
    const [adminFormDisplayName, setAdminFormDisplayName] = useState('');
    const [adminFormEmail, setAdminFormEmail] = useState('');
    const [adminFormRole, setAdminFormRole] = useState('admin');
    const [adminFormActive, setAdminFormActive] = useState(true);

    // =========================================================================
    // PHASE 2 STATE: Settings, Media Library, Career Page Preview, GA4 Views
    // =========================================================================
    // Site Settings State
    const [settings, setSettings] = useState({
        notificationEmails: ['contactus@vrmaitechnology.com'],
        departments: ['Engineering', 'AI & Machine Learning', 'Product & Design', 'Marketing & Sales', 'Operations', 'Human Resources', 'Customer Success'],
        locations: ['Bengaluru', 'Madurai', 'Remote', 'Hybrid'],
        jobTypes: ['Full-time', 'Part-time', 'Contract', 'Internship'],
        showGallerySection: true,
        acceptApplications: true
    });
    const [smtpInfo, setSmtpInfo] = useState(null);
    const [isLoadingSettings, setIsLoadingSettings] = useState(false);
    const [settingsSubTab, setSettingsSubTab] = useState('profile'); // 'profile' | 'careers' | 'email' | 'data'
    const [isSavingSettings, setIsSavingSettings] = useState(false);
    const [settingsMsg, setSettingsMsg] = useState({ type: '', text: '' });

    // My Profile Form State
    const [profileName, setProfileName] = useState('');
    const [profileEmail, setProfileEmail] = useState('');
    const [isSavingProfile, setIsSavingProfile] = useState(false);
    const [profileMsg, setProfileMsg] = useState({ type: '', text: '' });
    const [profileCurPass, setProfileCurPass] = useState('');
    const [profileNewPass, setProfileNewPass] = useState('');
    const [profileConfPass, setProfileConfPass] = useState('');
    const [isChangingProfilePass, setIsChangingProfilePass] = useState(false);
    const [profilePassMsg, setProfilePassMsg] = useState({ type: '', text: '' });
    const [signOutAllModal, setSignOutAllModal] = useState(false);
    const [isSigningOutAll, setIsSigningOutAll] = useState(false);

    // Careers Settings Chips Inputs
    const [newEmailInput, setNewEmailInput] = useState('');
    const [newDeptInput, setNewDeptInput] = useState('');
    const [newLocInput, setNewLocInput] = useState('');
    const [newJobTypeInput, setNewJobTypeInput] = useState('');

    // SMTP Test Email State
    const [testEmailTarget, setTestEmailTarget] = useState('');
    const [isSendingTestEmail, setIsSendingTestEmail] = useState(false);
    const [testEmailMsg, setTestEmailMsg] = useState({ type: '', text: '' });

    // CSV Export State
    const [isExportingCsv, setIsExportingCsv] = useState(false);
    const [exportCsvMsg, setExportCsvMsg] = useState({ type: '', text: '' });

    // GA4 Real Page Views State
    const [ga4Data, setGa4Data] = useState(null);

    // Media Library State
    const [mediaSelectedIds, setMediaSelectedIds] = useState(new Set());
    const [mediaStatusFilter, setMediaStatusFilter] = useState('all'); // 'all' | 'published' | 'hidden'
    const [mediaCategoryFilter, setMediaCategoryFilter] = useState('All');
    const [mediaSortOrder, setMediaSortOrder] = useState('newest'); // 'newest' | 'oldest'
    const [mediaSearch, setMediaSearch] = useState('');
    const [mediaDetailPhoto, setMediaDetailPhoto] = useState(null);
    const [mediaDetailForm, setMediaDetailForm] = useState({
        caption: '',
        category: 'Team Event',
        event: '',
        eventDate: '',
        altText: '',
        status: 'published'
    });
    const [mediaDetailError, setMediaDetailError] = useState('');
    const [isSavingMediaDetail, setIsSavingMediaDetail] = useState(false);
    const [isReplacingMediaImage, setIsReplacingMediaImage] = useState(false);
    const [mediaCopyFeedback, setMediaCopyFeedback] = useState(false);
    const [bulkActionModal, setBulkActionModal] = useState({
        show: false,
        action: '',
        count: 0
    });
    const [isExecutingBulk, setIsExecutingBulk] = useState(false);
    const replaceFileInputRef = useRef(null);

    // Career Page Preview State
    const [previewDevice, setPreviewDevice] = useState('desktop'); // 'desktop' | 'tablet' | 'mobile'
    const previewIframeRef = useRef(null);
    const [previewKey, setPreviewKey] = useState(0);

    const logout = useCallback(() => {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(USER_KEY);
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        setToken('');
        setCurrentUser(null);
        setIsAuthenticated(false);
        setJobs([]);
        setApplications([]);
        setGallery([]);
        setAdminUsers([]);
        setShowUserDropdown(false);
    }, []);

    const saveSession = useCallback((newToken, userObj, remember = true) => {
        const storage = remember ? localStorage : sessionStorage;
        storage.setItem(TOKEN_KEY, newToken);
        storage.setItem(USER_KEY, JSON.stringify(userObj));
        setToken(newToken);
        setCurrentUser(userObj);
        setIsAuthenticated(true);
    }, []);

    // Ctrl+K Global Search Keyboard Shortcut Listener
    useEffect(() => {
        const handleKeyDown = (e) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                searchInputRef.current?.focus();
            } else if (e.key === 'Escape') {
                setShowUserDropdown(false);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    // Hide floating scroll-to-top button on admin pages
    useEffect(() => {
        const btt = document.querySelector('.progress-wrap');
        if (btt) {
            btt.style.display = 'none';
        }
        return () => {
            if (btt) {
                btt.style.display = '';
            }
        };
    }, []);

    // Verify Auth on mount
    useEffect(() => {
        if (!token) {
            setIsAuthenticated(false);
            setAuthChecking(false);
            return;
        }

        fetch('/api/admin/me', {
            headers: { 'Authorization': `Bearer ${token}` }
        })
            .then(res => {
                if (res.ok) return res.json();
                throw new Error('Session invalid');
            })
            .then(data => {
                if (data && data.success && data.user) {
                    setIsAuthenticated(true);
                    setCurrentUser(data.user);
                    if (data.user.forcePasswordChange) {
                        setShowChangePassModal(true);
                    }
                } else {
                    logout();
                }
            })
            .catch(() => logout())
            .finally(() => setAuthChecking(false));
    }, [token, logout]);

    // Fetch Jobs
    const fetchJobs = useCallback(() => {
        if (!token) return;
        setIsLoadingJobs(true);

        fetch('/api/admin/careers/jobs', {
            headers: { 'Authorization': `Bearer ${token}` }
        })
            .then(res => {
                if (res.ok) return res.json();
                if (res.status === 401) { logout(); throw new Error('Expired'); }
                throw new Error('Failed');
            })
            .then(data => {
                if (data && data.success && Array.isArray(data.jobs)) {
                    setJobs(data.jobs);
                }
            })
            .catch(err => console.error(err))
            .finally(() => setIsLoadingJobs(false));
    }, [token, logout]);

    // Fetch Applications
    const fetchApplications = useCallback(() => {
        if (!token) return;
        setIsLoadingApps(true);

        fetch('/api/admin/careers/applications', {
            headers: { 'Authorization': `Bearer ${token}` }
        })
            .then(res => {
                if (res.ok) return res.json();
                if (res.status === 401) { logout(); throw new Error('Expired'); }
                throw new Error('Failed');
            })
            .then(data => {
                if (data && data.success && Array.isArray(data.applications)) {
                    setApplications(data.applications);
                }
            })
            .catch(err => console.error(err))
            .finally(() => setIsLoadingApps(false));
    }, [token, logout]);

    // Fetch Gallery Photos
    const fetchGallery = useCallback(() => {
        if (!token) return;
        setIsLoadingGallery(true);

        fetch('/api/admin/gallery', {
            headers: { 'Authorization': `Bearer ${token}` }
        })
            .then(res => {
                if (res.ok) return res.json();
                if (res.status === 401) { logout(); throw new Error('Expired'); }
                throw new Error('Failed');
            })
            .then(data => {
                if (data && data.success && Array.isArray(data.gallery)) {
                    setGallery(data.gallery);
                }
            })
            .catch(err => console.error(err))
            .finally(() => setIsLoadingGallery(false));
    }, [token, logout]);

    // Fetch Admin Users (Superadmin only)
    const fetchAdminUsers = useCallback(() => {
        if (!token || currentUser?.role !== 'superadmin') return;
        setIsLoadingAdmins(true);

        fetch('/api/admin/users', {
            headers: { 'Authorization': `Bearer ${token}` }
        })
            .then(res => {
                if (res.ok) return res.json();
                if (res.status === 401) { logout(); throw new Error('Expired'); }
                throw new Error('Failed');
            })
            .then(data => {
                if (data && data.success && Array.isArray(data.users)) {
                    setAdminUsers(data.users);
                }
            })
            .catch(err => console.error(err))
            .finally(() => setIsLoadingAdmins(false));
    }, [token, currentUser, logout]);

    // Fetch Recent Activity Log
    const fetchActivity = useCallback(() => {
        if (!token) return;
        setIsLoadingActivity(true);
        fetch('/api/admin/careers/activity', {
            headers: { 'Authorization': `Bearer ${token}` }
        })
            .then(res => {
                if (res.status === 401) { logout(); throw new Error('Expired'); }
                if (res.ok) return res.json();
                throw new Error('Failed');
            })
            .then(data => {
                if (data && data.success && Array.isArray(data.activity)) {
                    setRecentActivity(data.activity);
                }
            })
            .catch(err => console.error(err))
            .finally(() => setIsLoadingActivity(false));
    }, [token, logout]);

    // Live Website Status Health Check
    const checkLiveStatus = useCallback(async () => {
        setLiveStatus(prev => ({ ...prev, checking: true }));
        const t0 = performance.now();
        try {
            const res = await fetch('/api/careers/jobs', { cache: 'no-store' });
            const latency = Math.round(performance.now() - t0);
            if (res.ok) {
                setLiveStatus({
                    isLive: true,
                    latency,
                    lastChecked: new Date(),
                    checking: false
                });
            } else {
                setLiveStatus({
                    isLive: false,
                    latency,
                    lastChecked: new Date(),
                    checking: false
                });
            }
        } catch (e) {
            setLiveStatus({
                isLive: false,
                latency: null,
                lastChecked: new Date(),
                checking: false
            });
        }
    }, []);

    // Fetch Site Settings
    const fetchSettings = useCallback(() => {
        if (!token) return;
        setIsLoadingSettings(true);
        const endpoint = currentUser?.role === 'superadmin' ? '/api/admin/careers/settings' : '/api/careers/settings/public';
        fetch(endpoint, {
            headers: { 'Authorization': `Bearer ${token}` }
        })
            .then(res => {
                if (res.status === 401) { logout(); throw new Error('Expired'); }
                if (res.ok) return res.json();
                throw new Error('Failed');
            })
            .then(data => {
                if (data && data.success && data.settings) {
                    setSettings(data.settings);
                    if (data.smtpInfo) setSmtpInfo(data.smtpInfo);
                }
            })
            .catch(err => console.error('Error fetching settings:', err))
            .finally(() => setIsLoadingSettings(false));
    }, [token, currentUser?.role, logout]);

    // Fetch Verified GA4 Views (Real data only)
    const fetchViews = useCallback(() => {
        if (!token) return;
        fetch('/api/admin/careers/views', {
            headers: { 'Authorization': `Bearer ${token}` }
        })
            .then(res => res.ok ? res.json() : null)
            .then(data => {
                if (data && data.success && data.configured && typeof data.totalViews === 'number') {
                    setGa4Data(data);
                } else {
                    setGa4Data(null);
                }
            })
            .catch(() => setGa4Data(null));
    }, [token]);

    useEffect(() => {
        if (currentUser) {
            setProfileName(currentUser.displayName || currentUser.username || '');
            setProfileEmail(currentUser.email || '');
            setTestEmailTarget(currentUser.email || '');
        }
    }, [currentUser]);

    // Dashboard Post a Job handlers
    const handleAddDashRequirement = () => {
        const trimmed = dashReqInput.trim();
        if (trimmed && !dashRequirements.includes(trimmed)) {
            setDashRequirements(prev => [...prev, trimmed]);
            setDashReqInput('');
        }
    };

    const handleRemoveDashRequirement = (idx) => {
        setDashRequirements(prev => prev.filter((_, i) => i !== idx));
    };

    const handleFormatDesc = (command, value = null) => {
        document.execCommand(command, false, value);
        if (dashEditorRef.current) {
            setDashJobDesc(dashEditorRef.current.innerHTML);
        }
    };

    const handleSaveDashJob = async (status = 'published') => {
        if (!dashJobTitle.trim()) {
            setDashJobMsg({ type: 'danger', text: 'Job title is required.' });
            return;
        }
        const descContent = dashEditorRef.current ? dashEditorRef.current.innerHTML : dashJobDesc;
        if (!descContent || !descContent.trim() || descContent === '<br>') {
            setDashJobMsg({ type: 'danger', text: 'Job description is required.' });
            return;
        }

        setIsSavingDashJob(true);
        setDashJobMsg({ type: '', text: '' });

        try {
            const payload = {
                title: dashJobTitle.trim(),
                department: dashJobDept,
                location: dashJobLocation,
                employmentType: dashJobType,
                employmentTypeSchema: dashJobTypeSchema,
                experience: dashJobExperience.trim(),
                salaryMin: dashSalaryMin !== '' ? Number(dashSalaryMin) : null,
                salaryMax: dashSalaryMax !== '' ? Number(dashSalaryMax) : null,
                salaryCurrency: dashSalaryCurrency || 'INR',
                salaryUnit: dashSalaryUnit,
                showSalary: dashShowSalary,
                shortDescription: sanitizeHtml(descContent),
                requirements: dashRequirements,
                status
            };

            const res = await fetch('/api/admin/careers/jobs', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.message || 'Failed to save job opening');
            }

            setDashJobMsg({
                type: 'success',
                text: status === 'published' ? `Job "${payload.title}" published live!` : `Job "${payload.title}" saved as draft.`
            });
            setDashJobTitle('');
            setDashJobDesc('');
            if (dashEditorRef.current) dashEditorRef.current.innerHTML = '';
            setDashRequirements([]);
            setDashReqInput('');
            setDashSalaryMin('');
            setDashSalaryMax('');
            setDashShowSalary(false);
            fetchJobs();
            fetchActivity();
        } catch (err) {
            setDashJobMsg({ type: 'danger', text: err.message });
        } finally {
            setIsSavingDashJob(false);
        }
    };

    // Dashboard Life at VRM Upload handlers
    const MAX_GALLERY_BATCH = 10;
    const MAX_GALLERY_FILE_BYTES = 5 * 1024 * 1024;
    const VALID_GALLERY_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
    const VALID_GALLERY_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];

    const isAllowedGalleryImage = (file) => {
        if (!file) return false;
        const name = (file.name || '').toLowerCase();
        const hasValidExt = VALID_GALLERY_EXTS.some(ext => name.endsWith(ext));
        return VALID_GALLERY_MIMES.includes(file.type) || hasValidExt;
    };

    const handleAddFiles = (filesList) => {
        const incoming = Array.from(filesList || []);
        if (incoming.length === 0) return;

        setDashUploadMsg({ type: '', text: '' });
        const remainingSlots = MAX_GALLERY_BATCH - dashUploadFiles.length;
        if (remainingSlots <= 0) {
            setDashUploadMsg({ type: 'danger', text: `Maximum ${MAX_GALLERY_BATCH} photos allowed per batch.` });
            return;
        }

        const slice = incoming.slice(0, remainingSlots);
        if (incoming.length > remainingSlots) {
            setDashUploadMsg({ type: 'warning', text: `Only ${MAX_GALLERY_BATCH} photos allowed per batch. Extra files were skipped.` });
        }

        const newFiles = slice.map((file, idx) => {
            const validImg = isAllowedGalleryImage(file);
            const withinSize = file.size <= MAX_GALLERY_FILE_BYTES;
            let status = 'pending';
            let error = '';
            if (!validImg) {
                status = 'failed';
                error = 'invalid format (JPG, PNG, WebP only)';
            } else if (!withinSize) {
                status = 'failed';
                error = 'too large (max 5 MB)';
            }
            return {
                id: `upload_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
                file,
                name: file.name,
                size: file.size,
                previewUrl: validImg ? URL.createObjectURL(file) : '',
                caption: '',
                altText: '',
                status,
                error
            };
        });
        setDashUploadFiles(prev => [...prev, ...newFiles]);
    };

    const handleRemoveDashFile = (id) => {
        setDashUploadFiles(prev => {
            const match = prev.find(f => f.id === id);
            if (match && match.previewUrl) URL.revokeObjectURL(match.previewUrl);
            return prev.filter(f => f.id !== id);
        });
    };

    const handleUpdateDashFileField = (id, field, value) => {
        setDashUploadFiles(prev => prev.map(f => (f.id === id ? { ...f, [field]: value } : f)));
    };

    const applyBulkMetaToBatch = (items, bulkCaption, bulkAlt, overwrite) => {
        const cap = bulkCaption.trim();
        const alt = bulkAlt.trim();
        const altTargets = items.filter(
            it => it.status !== 'uploaded' && it.status !== 'failed' && alt && (overwrite || !it.altText.trim())
        );
        const totalAltTargets = altTargets.length;
        let altSeq = 0;

        return items.map(item => {
            if (item.status === 'uploaded' || item.status === 'failed') return item;
            let nextCaption = item.caption;
            if (cap && (overwrite || !item.caption.trim())) {
                nextCaption = cap;
            }
            let nextAlt = item.altText;
            if (alt && (overwrite || !item.altText.trim())) {
                altSeq += 1;
                nextAlt = totalAltTargets > 1 ? `${alt} - photo ${altSeq}` : alt;
            }
            return { ...item, caption: nextCaption, altText: nextAlt };
        });
    };

    const deduplicateBatchAltTexts = (validItems) => {
        const counts = new Map();
        validItems.forEach(item => {
            const key = item.altText.trim();
            counts.set(key, (counts.get(key) || 0) + 1);
        });
        const seen = new Map();
        return validItems.map(item => {
            const key = item.altText.trim();
            if ((counts.get(key) || 0) > 1) {
                const idx = (seen.get(key) || 0) + 1;
                seen.set(key, idx);
                return { ...item, altText: `${key} - photo ${idx}` };
            }
            return { ...item, altText: key };
        });
    };

    const handleApplyBulkDash = () => {
        setDashUploadFiles(prev => applyBulkMetaToBatch(prev, dashBulkCaption, dashBulkAltText, dashBulkOverwrite));
    };

    const handleUploadDashPhotos = async () => {
        if (dashUploadFiles.length === 0) {
            setDashUploadMsg({ type: 'danger', text: 'Please select or drag at least one photo to upload.' });
            return;
        }

        const validItems = dashUploadFiles.filter(f => f.status !== 'failed');
        const preFailed = dashUploadFiles.filter(f => f.status === 'failed');

        if (validItems.length === 0) {
            setDashUploadMsg({ type: 'danger', text: `0 uploaded, ${preFailed.length} failed (${preFailed[0]?.error || 'invalid file'}).` });
            return;
        }

        const missingAlt = validItems.some(f => !f.altText.trim());
        if (missingAlt) {
            setDashUploadMsg({ type: 'danger', text: 'Alt text is required for every valid photo (used for SEO).' });
            return;
        }

        setIsUploadingDashPhotos(true);
        setDashUploadMsg({ type: '', text: '' });
        setDashUploadFiles(prev => prev.map(f => (f.status === 'failed' ? f : { ...f, status: 'uploading', error: '' })));
        setDashUploadProgress({
            current: validItems.length,
            total: validItems.length,
            message: `Uploading ${validItems.length} photo(s)...`
        });

        try {
            const preparedItems = deduplicateBatchAltTexts(validItems);
            const formData = new FormData();
            const metadata = preparedItems.map(item => ({
                caption: item.caption.trim(),
                altText: item.altText,
                category: dashCategory,
                eventDate: dashEventDate,
                status: 'published'
            }));
            preparedItems.forEach(item => formData.append('photos', item.file));
            formData.append('metadata', JSON.stringify(metadata));

            const res = await fetch('/api/admin/gallery/bulk', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });
            const data = await res.json().catch(() => ({}));
            const results = Array.isArray(data.results) ? data.results : [];

            let uploadedCount = 0;
            const serverFailed = [];
            const resultById = new Map();

            validItems.forEach((v, idx) => {
                const r = results[idx];
                if (r && r.success) {
                    uploadedCount++;
                    resultById.set(v.id, { status: 'uploaded', error: '' });
                } else {
                    const errReason = r?.error || data.message || 'upload failed';
                    serverFailed.push({ reason: errReason });
                    resultById.set(v.id, { status: 'failed', error: errReason });
                }
            });

            setDashUploadFiles(prev => prev.map(item => {
                const outcome = resultById.get(item.id);
                return outcome ? { ...item, ...outcome } : item;
            }));

            const totalFailed = preFailed.length + serverFailed.length;
            const firstReason = preFailed[0]?.error || serverFailed[0]?.reason || '';
            const summaryParts = [];
            if (uploadedCount > 0) summaryParts.push(`${uploadedCount} uploaded`);
            if (totalFailed > 0) summaryParts.push(`${totalFailed} failed${firstReason ? ` (${firstReason})` : ''}`);

            setDashUploadMsg({
                type: uploadedCount > 0 ? (totalFailed > 0 ? 'warning' : 'success') : 'danger',
                text: summaryParts.join(', ') || 'Upload completed.'
            });

            if (uploadedCount > 0) {
                fetchGallery();
                fetchActivity();
            }
        } catch (err) {
            setDashUploadMsg({ type: 'danger', text: 'Connection error while uploading photos.' });
            setDashUploadFiles(prev => prev.map(f => (f.status === 'uploading' ? { ...f, status: 'failed', error: 'network error' } : f)));
        } finally {
            setIsUploadingDashPhotos(false);
            setDashUploadProgress({ current: 0, total: 0, message: '' });
        }
    };

    useEffect(() => {
        if (isAuthenticated) {
            fetchJobs();
            fetchApplications();
            fetchGallery();
            fetchActivity();
            fetchSettings();
            fetchViews();
            checkLiveStatus();
            if (currentUser?.role === 'superadmin') {
                fetchAdminUsers();
            }
        }
    }, [isAuthenticated, currentUser?.role, fetchJobs, fetchApplications, fetchGallery, fetchActivity, fetchSettings, fetchViews, checkLiveStatus, fetchAdminUsers]);

    // --------------------------------------------------------------------------
    // AUTH HANDLERS
    // --------------------------------------------------------------------------
    const handleLoginSubmit = async (e) => {
        e.preventDefault();
        setLoginError('');
        setIsLoggingIn(true);

        try {
            const res = await fetch('/api/admin/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: loginUser, password: loginPass })
            });

            const data = await res.json().catch(() => ({}));

            if (res.ok && data.success && data.token) {
                saveSession(data.token, data.user, rememberMe);
                setLoginUser('');
                setLoginPass('');
                if (data.user?.forcePasswordChange) {
                    setShowChangePassModal(true);
                }
            } else {
                setLoginError(data.message || 'Invalid username or password.');
            }
        } catch (err) {
            setLoginError('Connection error. Please try again.');
        } finally {
            setIsLoggingIn(false);
        }
    };

    const handleForgotSubmit = async (e) => {
        e.preventDefault();
        setForgotStatus({ type: '', message: '' });
        setIsSendingForgot(true);

        try {
            const res = await fetch('/api/admin/forgot-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identifier: forgotIdentifier.trim() })
            });
            const data = await res.json().catch(() => ({}));
            setForgotStatus({
                type: 'success',
                message: data.message || 'If the account exists, a reset email was sent.'
            });
        } catch (err) {
            setForgotStatus({ type: 'error', message: 'Failed to request password reset. Try again.' });
        } finally {
            setIsSendingForgot(false);
        }
    };

    const handleResetSubmit = async (e) => {
        e.preventDefault();
        if (resetNewPass.length < 12) {
            setResetStatus({ type: 'error', message: 'Password must be at least 12 characters long.' });
            return;
        }
        if (resetNewPass !== resetConfirmPass) {
            setResetStatus({ type: 'error', message: 'Passwords do not match.' });
            return;
        }

        setIsResetting(true);
        setResetStatus({ type: '', message: '' });

        try {
            const res = await fetch('/api/admin/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token: resetToken, newPassword: resetNewPass })
            });
            const data = await res.json().catch(() => ({}));

            if (res.ok && data.success) {
                setResetStatus({
                    type: 'success',
                    message: data.message || 'Password has been reset successfully! You can now log in.'
                });
                setResetNewPass('');
                setResetConfirmPass('');
            } else {
                setResetStatus({ type: 'error', message: data.message || 'Failed to reset password.' });
            }
        } catch (err) {
            setResetStatus({ type: 'error', message: 'Connection error. Please try again.' });
        } finally {
            setIsResetting(false);
        }
    };

    const handleChangePasswordSubmit = async (e) => {
        e.preventDefault();
        if (newPassword.length < 12) {
            setChangePassStatus({ type: 'error', message: 'New password must be at least 12 characters.' });
            return;
        }
        if (newPassword !== confirmNewPassword) {
            setChangePassStatus({ type: 'error', message: 'New passwords do not match.' });
            return;
        }

        setIsChangingPass(true);
        setChangePassStatus({ type: '', message: '' });

        try {
            const res = await fetch('/api/admin/change-password', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ currentPassword, newPassword })
            });
            const data = await res.json().catch(() => ({}));

            if (res.ok && data.success) {
                setChangePassStatus({ type: 'success', message: 'Password updated successfully!' });
                if (data.token) {
                    saveSession(data.token, data.user, true);
                }
                setTimeout(() => {
                    setShowChangePassModal(false);
                    setCurrentPassword('');
                    setNewPassword('');
                    setConfirmNewPassword('');
                    setChangePassStatus({ type: '', message: '' });
                }, 1500);
            } else {
                setChangePassStatus({ type: 'error', message: data.message || 'Failed to change password.' });
            }
        } catch (err) {
            setChangePassStatus({ type: 'error', message: 'Connection error. Please try again.' });
        } finally {
            setIsChangingPass(false);
        }
    };

    // --------------------------------------------------------------------------
    // GALLERY ACTIONS (Life at VRM)
    // --------------------------------------------------------------------------
    const handleOpenUploadModal = () => {
        setEditingPhoto(null);
        setPhotoFile(null);
        setPhotoPreview('');
        setPhotoCaption('');
        setPhotoCategory('Fun Friday');
        setPhotoEvent('');
        setPhotoEventDate(new Date().toISOString().slice(0, 10));
        setPhotoAltText('');
        setPhotoStatus('published');
        uploadBatchFiles.forEach(f => f.previewUrl && URL.revokeObjectURL(f.previewUrl));
        setUploadBatchFiles([]);
        setUploadBatchSummary(null);
        setModalBulkCaption('');
        setModalBulkAltText('');
        setModalBulkOverwrite(false);
        setGalleryFormError('');
        setShowUploadModal(true);
    };

    const handleOpenEditPhotoModal = (photo) => {
        setEditingPhoto(photo);
        setPhotoFile(null);
        setPhotoPreview(photo.thumbPath || photo.imagePath);
        setPhotoCaption(photo.caption || '');
        setPhotoCategory(photo.category || 'Team Event');
        setPhotoEvent(photo.event || '');
        setPhotoEventDate(photo.eventDate || (photo.createdAt || '').slice(0, 10));
        setPhotoAltText(photo.altText || '');
        setPhotoStatus(photo.status || 'published');
        setUploadBatchFiles([]);
        setUploadBatchSummary(null);
        setGalleryFormError('');
        setShowUploadModal(true);
    };

    const handleAddModalFiles = (filesList) => {
        const incoming = Array.from(filesList || []);
        if (incoming.length === 0) return;

        setGalleryFormError('');
        setUploadBatchSummary(null);

        const remainingSlots = MAX_GALLERY_BATCH - uploadBatchFiles.length;
        if (remainingSlots <= 0) {
            setGalleryFormError(`Maximum ${MAX_GALLERY_BATCH} photos allowed per batch.`);
            return;
        }

        const slice = incoming.slice(0, remainingSlots);
        if (incoming.length > remainingSlots) {
            setGalleryFormError(`Maximum ${MAX_GALLERY_BATCH} photos allowed per batch. Extra files were skipped.`);
        }

        const nextItems = slice.map((file, idx) => {
            const validImg = isAllowedGalleryImage(file);
            const withinSize = file.size <= MAX_GALLERY_FILE_BYTES;
            let status = 'pending';
            let error = '';
            if (!validImg) {
                status = 'failed';
                error = 'invalid format (JPG, PNG, WebP only)';
            } else if (!withinSize) {
                status = 'failed';
                error = 'too large (max 5 MB)';
            }
            return {
                id: `modal_upload_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
                file,
                name: file.name,
                size: file.size,
                previewUrl: validImg ? URL.createObjectURL(file) : '',
                caption: '',
                altText: '',
                status,
                error
            };
        });

        setUploadBatchFiles(prev => [...prev, ...nextItems]);
    };

    const handleRemoveModalFile = (id) => {
        setUploadBatchFiles(prev => {
            const match = prev.find(f => f.id === id);
            if (match && match.previewUrl) URL.revokeObjectURL(match.previewUrl);
            return prev.filter(f => f.id !== id);
        });
    };

    const handleUpdateModalFileField = (id, field, value) => {
        setUploadBatchFiles(prev => prev.map(f => (f.id === id ? { ...f, [field]: value } : f)));
    };

    const handleApplyBulkModal = () => {
        setUploadBatchFiles(prev => applyBulkMetaToBatch(prev, modalBulkCaption, modalBulkAltText, modalBulkOverwrite));
    };

    const handleSavePhoto = async (e) => {
        e.preventDefault();
        setGalleryFormError('');
        setUploadBatchSummary(null);

        if (editingPhoto) {
            if (!photoAltText.trim()) {
                setGalleryFormError('Alt text is required for accessibility and privacy compliance.');
                return;
            }
            setIsSavingPhoto(true);
            try {
                const res = await fetch(`/api/admin/gallery/${editingPhoto.id}`, {
                    method: 'PUT',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        caption: photoCaption.trim(),
                        category: photoCategory.trim().slice(0, 60),
                        event: photoEvent.trim().slice(0, 60),
                        eventDate: photoEventDate,
                        altText: photoAltText.trim(),
                        status: photoStatus
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.success) {
                    setShowUploadModal(false);
                    fetchGallery();
                } else {
                    setGalleryFormError(data.message || 'Failed to update photo.');
                }
            } catch (err) {
                setGalleryFormError('Connection error. Failed to save photo.');
            } finally {
                setIsSavingPhoto(false);
            }
            return;
        }

        if (uploadBatchFiles.length === 0) {
            setGalleryFormError('Please select at least one photo to upload.');
            return;
        }

        const validItems = uploadBatchFiles.filter(f => f.status !== 'failed');
        const preFailed = uploadBatchFiles.filter(f => f.status === 'failed');

        if (validItems.length === 0) {
            setUploadBatchSummary({
                type: 'danger',
                text: `0 uploaded, ${preFailed.length} failed (${preFailed[0]?.error || 'invalid file'})`
            });
            return;
        }

        const missingAlt = validItems.some(f => !f.altText.trim());
        if (missingAlt) {
            setGalleryFormError('Alt text is required for every selected photo (used for SEO).');
            return;
        }

        setIsSavingPhoto(true);
        setUploadBatchFiles(prev => prev.map(f => (f.status === 'failed' ? f : { ...f, status: 'uploading', error: '' })));

        try {
            const preparedItems = deduplicateBatchAltTexts(validItems);
            const formData = new FormData();
            const metadata = preparedItems.map(item => ({
                caption: item.caption.trim(),
                altText: item.altText,
                category: photoCategory.trim().slice(0, 60) || 'Team Event',
                event: photoEvent.trim().slice(0, 60),
                eventDate: photoEventDate,
                status: photoStatus
            }));
            preparedItems.forEach(item => formData.append('photos', item.file));
            formData.append('metadata', JSON.stringify(metadata));

            const res = await fetch('/api/admin/gallery/bulk', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });
            const data = await res.json().catch(() => ({}));
            const results = Array.isArray(data.results) ? data.results : [];

            let uploadedCount = 0;
            const serverFailed = [];
            const resultById = new Map();

            validItems.forEach((v, idx) => {
                const r = results[idx];
                if (r && r.success) {
                    uploadedCount++;
                    resultById.set(v.id, { status: 'uploaded', error: '' });
                } else {
                    const errReason = r?.error || data.message || 'upload failed';
                    serverFailed.push({ reason: errReason });
                    resultById.set(v.id, { status: 'failed', error: errReason });
                }
            });

            setUploadBatchFiles(prev => prev.map(item => {
                const outcome = resultById.get(item.id);
                return outcome ? { ...item, ...outcome } : item;
            }));

            const totalFailed = preFailed.length + serverFailed.length;
            const firstReason = preFailed[0]?.error || serverFailed[0]?.reason || '';
            const summaryParts = [];
            if (uploadedCount > 0) summaryParts.push(`${uploadedCount} uploaded`);
            if (totalFailed > 0) summaryParts.push(`${totalFailed} failed${firstReason ? ` (${firstReason})` : ''}`);

            setUploadBatchSummary({
                type: uploadedCount > 0 ? (totalFailed > 0 ? 'warning' : 'success') : 'danger',
                text: summaryParts.join(', ') || 'Upload completed.'
            });

            if (uploadedCount > 0) {
                fetchGallery();
                fetchActivity();
            }
        } catch (err) {
            setGalleryFormError('Connection error. Failed to upload photos.');
            setUploadBatchFiles(prev => prev.map(f => (f.status === 'uploading' ? { ...f, status: 'failed', error: 'network error' } : f)));
        } finally {
            setIsSavingPhoto(false);
        }
    };

    const handleTogglePhotoPublish = async (photo) => {
        const nextStatus = photo.status === 'published' ? 'hidden' : 'published';
        try {
            const res = await fetch(`/api/admin/gallery/${photo.id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ status: nextStatus })
            });
            if (res.ok) fetchGallery();
        } catch (err) {
            console.error(err);
        }
    };

    const handleReorderPhoto = async (index, direction) => {
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= gallery.length) return;

        const newGallery = [...gallery];
        const [moved] = newGallery.splice(index, 1);
        newGallery.splice(targetIndex, 0, moved);

        const orderedIds = newGallery.map(g => g.id);
        setGallery(newGallery);

        try {
            await fetch('/api/admin/gallery/reorder', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ orderedIds })
            });
        } catch (err) {
            fetchGallery();
        }
    };

    const handleDeletePhoto = async () => {
        if (!photoToDelete) return;
        setIsDeletingPhoto(true);

        try {
            const res = await fetch(`/api/admin/gallery/${photoToDelete.id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                setPhotoToDelete(null);
                fetchGallery();
            }
        } catch (err) {
            console.error('Failed to delete photo:', err);
        } finally {
            setIsDeletingPhoto(false);
        }
    };

    // Bulk Actions for Gallery
    const toggleSelectPhoto = (id) => {
        setSelectedPhotoIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const toggleSelectAllPhotos = (currentPhotos) => {
        if (selectedPhotoIds.size === currentPhotos.length && currentPhotos.length > 0) {
            setSelectedPhotoIds(new Set());
        } else {
            setSelectedPhotoIds(new Set(currentPhotos.map(p => p.id)));
        }
    };

    const handleBulkPublish = async () => {
        if (selectedPhotoIds.size === 0) return;
        for (const id of selectedPhotoIds) {
            await fetch(`/api/admin/gallery/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ status: 'published' })
            }).catch(() => {});
        }
        setSelectedPhotoIds(new Set());
        fetchGallery();
    };

    const handleBulkHide = async () => {
        if (selectedPhotoIds.size === 0) return;
        for (const id of selectedPhotoIds) {
            await fetch(`/api/admin/gallery/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ status: 'hidden' })
            }).catch(() => {});
        }
        setSelectedPhotoIds(new Set());
        fetchGallery();
    };

    const handleBulkDelete = async () => {
        if (selectedPhotoIds.size === 0) return;
        if (!window.confirm(`Permanently delete ${selectedPhotoIds.size} selected photos?`)) return;
        for (const id of selectedPhotoIds) {
            await fetch(`/api/admin/gallery/${id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            }).catch(() => {});
        }
        setSelectedPhotoIds(new Set());
        fetchGallery();
    };

    // --------------------------------------------------------------------------
    // JOBS ACTIONS
    // --------------------------------------------------------------------------
    const handleTitleChange = (val) => {
        setFormTitle(val);
        if (!editingJobId) {
            const autoSlug = val
                .toLowerCase()
                .trim()
                .replace(/[^\w\s-]/g, '')
                .replace(/[\s_-]+/g, '-')
                .replace(/^-+|-+$/g, '');
            setFormSlug(autoSlug);
        }
    };

    const mapJobTypeToSchema = (val) => {
        const lower = String(val || '').toLowerCase();
        if (lower.includes('intern') || lower.includes('trainee')) return 'INTERN';
        if (lower.includes('part')) return 'PART_TIME';
        if (lower.includes('temp')) return 'TEMPORARY';
        if (lower.includes('contract')) return 'CONTRACTOR';
        return 'FULL_TIME';
    };

    const handleOpenAddJobModal = () => {
        setEditingJobId(null);
        setFormTitle('');
        setFormSlug('');
        setFormDepartment('Engineering');
        setFormLocation('Bengaluru');
        setFormEmploymentType('Full-time');
        setFormEmploymentTypeSchema('FULL_TIME');
        setFormExperience('Fresher');
        setFormSalaryMin('');
        setFormSalaryMax('');
        setFormSalaryCurrency('INR');
        setFormSalaryUnit('YEAR');
        setFormShowSalary(false);
        setFormShortDesc('');
        setFormResponsibilities('');
        setFormRequirements('');
        setFormJobStatus('draft');
        setFormApplyLink('');
        setJobFormError('');
        setShowEditJobModal(true);
    };

    const handleOpenEditJobModal = (job) => {
        setEditingJobId(job.id);
        setFormTitle(job.title || '');
        setFormSlug(job.slug || '');
        setFormDepartment(job.department || 'Engineering');
        setFormLocation(job.location || 'Bengaluru');
        setFormEmploymentType(job.employmentType || 'Full-time');
        setFormEmploymentTypeSchema(job.employmentTypeSchema || mapJobTypeToSchema(job.employmentType));
        setFormExperience(job.experience || '');
        setFormSalaryMin(job.salaryMin !== null && job.salaryMin !== undefined ? String(job.salaryMin) : '');
        setFormSalaryMax(job.salaryMax !== null && job.salaryMax !== undefined ? String(job.salaryMax) : '');
        setFormSalaryCurrency(job.salaryCurrency || 'INR');
        setFormSalaryUnit(job.salaryUnit || 'YEAR');
        setFormShowSalary(Boolean(job.showSalary));
        setFormShortDesc(job.shortDescription || '');
        setFormResponsibilities(Array.isArray(job.responsibilities) ? job.responsibilities.join('\n') : (job.responsibilities || ''));
        setFormRequirements(Array.isArray(job.requirements) ? job.requirements.join('\n') : (job.requirements || ''));
        setFormJobStatus(job.status || 'draft');
        setFormApplyLink(job.applyLink || '');
        setJobFormError('');
        setShowEditJobModal(true);
    };

    useEffect(() => {
        if (!showEditJobModal) return;
        const rafId = requestAnimationFrame(() => {
            autoGrowTextarea(shortDescRef.current);
            autoGrowTextarea(responsibilitiesRef.current);
            autoGrowTextarea(requirementsRef.current);
        });
        return () => cancelAnimationFrame(rafId);
    }, [showEditJobModal, editingJobId, autoGrowTextarea]);

    const handleSaveJob = async (e) => {
        e.preventDefault();
        setJobFormError('');
        setIsSavingJob(true);

        const payload = {
            title: formTitle.trim(),
            slug: formSlug.trim(),
            department: formDepartment.trim(),
            location: formLocation.trim(),
            employmentType: formEmploymentType.trim(),
            employmentTypeSchema: formEmploymentTypeSchema,
            experience: formExperience.trim(),
            salaryMin: formSalaryMin !== '' ? Number(formSalaryMin) : null,
            salaryMax: formSalaryMax !== '' ? Number(formSalaryMax) : null,
            salaryCurrency: (formSalaryCurrency || 'INR').trim().toUpperCase(),
            salaryUnit: formSalaryUnit,
            showSalary: formShowSalary,
            shortDescription: formShortDesc.trim(),
            responsibilities: formResponsibilities.split('\n').map(s => s.trim()).filter(Boolean),
            requirements: formRequirements.split('\n').map(s => s.trim()).filter(Boolean),
            status: formJobStatus,
            applyEmail: 'contactus@vrmaitechnology.com',
            applyLink: formApplyLink.trim()
        };

        const url = editingJobId ? `/api/admin/careers/jobs/${editingJobId}` : '/api/admin/careers/jobs';
        const method = editingJobId ? 'PUT' : 'POST';

        try {
            const res = await fetch(url, {
                method,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(payload)
            });

            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                setShowEditJobModal(false);
                fetchJobs();
            } else {
                setJobFormError(data.message || 'Failed to save job posting.');
            }
        } catch (err) {
            setJobFormError('Connection error. Failed to save job.');
        } finally {
            setIsSavingJob(false);
        }
    };

    const handleQuickJobStatusChange = async (jobId, newStatus) => {
        try {
            const res = await fetch(`/api/admin/careers/jobs/${jobId}/status`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ status: newStatus })
            });
            if (res.ok) fetchJobs();
        } catch (err) {
            console.error(err);
        }
    };

    const handleDeleteJob = async () => {
        if (!jobToDelete) return;
        setIsDeletingJob(true);

        try {
            const res = await fetch(`/api/admin/careers/jobs/${jobToDelete.id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                setJobToDelete(null);
                fetchJobs();
            }
        } catch (err) {
            console.error('Failed to delete job:', err);
        } finally {
            setIsDeletingJob(false);
        }
    };

    // --------------------------------------------------------------------------
    // APPLICATIONS ACTIONS
    // --------------------------------------------------------------------------
    const handleUpdateAppStatus = async (appId, newStatus) => {
        try {
            const res = await fetch(`/api/admin/careers/applications/${appId}/status`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ status: newStatus })
            });
            if (res.ok) {
                fetchApplications();
                if (selectedApp && selectedApp.id === appId) {
                    setSelectedApp(prev => ({ ...prev, status: newStatus }));
                }
            }
        } catch (err) {
            console.error(err);
        }
    };

    const handleDeleteApp = async () => {
        if (!appToDelete) return;
        setIsDeletingApp(true);

        try {
            const res = await fetch(`/api/admin/careers/applications/${appToDelete.id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                setAppToDelete(null);
                if (selectedApp && selectedApp.id === appToDelete.id) {
                    setSelectedApp(null);
                }
                fetchApplications();
            }
        } catch (err) {
            console.error(err);
        } finally {
            setIsDeletingApp(false);
        }
    };

    const handleDownloadResume = async (app) => {
        if (!app || !app.storedFileName) {
            setResumeToast({ type: 'danger', message: 'No resume attached to this application.' });
            setTimeout(() => setResumeToast(null), 5000);
            return;
        }

        try {
            setDownloadingAppId(app.id);
            setResumeToast(null);

            const res = await fetch(`/api/admin/careers/applications/${app.id}/resume`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });

            if (!res.ok) {
                let errorMsg = 'Failed to download resume.';
                try {
                    const errorData = await res.json();
                    if (errorData && errorData.message) {
                        errorMsg = errorData.message;
                    }
                } catch (e) {
                    errorMsg = `Download failed (${res.status} ${res.statusText})`;
                }
                throw new Error(errorMsg);
            }

            // Extract filename from Content-Disposition header if available, or fallback to candidate name + original extension
            let filename = app.originalFileName || `resume_${(app.fullName || 'candidate').replace(/\s+/g, '_')}`;
            const disposition = res.headers.get('Content-Disposition') || res.headers.get('content-disposition');
            if (disposition && disposition.includes('filename=')) {
                const match = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
                if (match && match[1]) {
                    filename = match[1].replace(/['"]/g, '').trim();
                }
            }

            const blob = await res.blob();
            const blobUrl = window.URL.createObjectURL(blob);
            const downloadLink = document.createElement('a');
            downloadLink.style.display = 'none';
            downloadLink.href = blobUrl;
            downloadLink.download = filename;
            document.body.appendChild(downloadLink);
            downloadLink.click();

            setTimeout(() => {
                window.URL.revokeObjectURL(blobUrl);
                if (downloadLink.parentNode) {
                    downloadLink.parentNode.removeChild(downloadLink);
                }
            }, 1000);

            setResumeToast({ type: 'success', message: `Downloaded: ${filename}` });
            setTimeout(() => setResumeToast(null), 4000);
        } catch (err) {
            console.error('Resume download error:', err);
            setResumeToast({ type: 'danger', message: err.message || 'Error downloading resume file.' });
            setTimeout(() => setResumeToast(null), 6000);
        } finally {
            setDownloadingAppId(null);
        }
    };

    // --------------------------------------------------------------------------
    // ADMIN USERS ACTIONS (Superadmin only)
    // --------------------------------------------------------------------------
    const handleOpenAddAdminModal = () => {
        setEditingAdmin(null);
        setAdminFormUsername('');
        setAdminFormDisplayName('');
        setAdminFormEmail('');
        setAdminFormRole('admin');
        setAdminFormActive(true);
        setAdminFormError('');
        setShowAddAdminModal(true);
    };

    const handleOpenEditAdminModal = (adm) => {
        setEditingAdmin(adm);
        setAdminFormUsername(adm.username);
        setAdminFormDisplayName(adm.displayName || '');
        setAdminFormEmail(adm.email || '');
        setAdminFormRole(adm.role || 'admin');
        setAdminFormActive(adm.active !== false);
        setAdminFormError('');
        setShowAddAdminModal(true);
    };

    const handleSaveAdminUser = async (e) => {
        e.preventDefault();
        setAdminFormError('');
        setIsSavingAdmin(true);

        try {
            if (editingAdmin) {
                const res = await fetch(`/api/admin/users/${editingAdmin.id}`, {
                    method: 'PATCH',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        displayName: adminFormDisplayName.trim(),
                        email: adminFormEmail.trim(),
                        role: adminFormRole,
                        active: adminFormActive
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.success) {
                    setShowAddAdminModal(false);
                    fetchAdminUsers();
                } else {
                    setAdminFormError(data.message || 'Failed to update admin account.');
                }
            } else {
                const res = await fetch('/api/admin/users', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        username: adminFormUsername.trim(),
                        displayName: adminFormDisplayName.trim(),
                        email: adminFormEmail.trim(),
                        role: adminFormRole
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.success) {
                    setShowAddAdminModal(false);
                    fetchAdminUsers();
                    setTempPasswordModal({
                        show: true,
                        username: data.user.username,
                        password: data.tempPassword,
                        message: `Admin user "${data.user.username}" created successfully! Please share this one-time temporary password with them. They will be required to change it on their first login.`
                    });
                    setCopySuccess(false);
                } else {
                    setAdminFormError(data.message || 'Failed to create admin account.');
                }
            }
        } catch (err) {
            setAdminFormError('Connection error. Failed to save admin account.');
        } finally {
            setIsSavingAdmin(false);
        }
    };

    const handleResetAdminPassword = async (adminId, adminUsername) => {
        if (!window.confirm(`Generate a new temporary password for "${adminUsername}"? Their current session will be invalidated.`)) {
            return;
        }

        try {
            const res = await fetch(`/api/admin/users/${adminId}/reset-password`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json().catch(() => ({}));

            if (res.ok && data.success) {
                setTempPasswordModal({
                    show: true,
                    username: adminUsername,
                    password: data.tempPassword,
                    message: `Password reset for "${adminUsername}". Please copy and share this temporary password with them.`
                });
                setCopySuccess(false);
            } else {
                alert(data.message || 'Failed to reset password.');
            }
        } catch (err) {
            alert('Failed to reset password. Connection error.');
        }
    };

    const handleDeleteAdmin = async () => {
        if (!adminToDelete) return;
        setIsDeletingAdmin(true);

        try {
            const res = await fetch(`/api/admin/users/${adminToDelete.id}`, {
                method: 'DELETE',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json().catch(() => ({}));

            if (res.ok && data.success) {
                setAdminToDelete(null);
                fetchAdminUsers();
            } else {
                alert(data.message || 'Failed to delete admin.');
            }
        } catch (err) {
            alert('Connection error while deleting admin.');
        } finally {
            setIsDeletingAdmin(false);
        }
    };

    const copyTempPasswordToClipboard = () => {
        if (tempPasswordModal.password) {
            navigator.clipboard.writeText(tempPasswordModal.password);
            setCopySuccess(true);
            setTimeout(() => setCopySuccess(false), 2500);
        }
    };

    // --------------------------------------------------------------------------
    // PHASE 2: MEDIA LIBRARY HANDLERS
    // --------------------------------------------------------------------------
    const handleToggleSelectMedia = (id) => {
        setMediaSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    };

    const handleSelectAllMedia = (items) => {
        if (mediaSelectedIds.size === items.length && items.length > 0) {
            setMediaSelectedIds(new Set());
        } else {
            setMediaSelectedIds(new Set(items.map(item => item.id)));
        }
    };

    const handleOpenMediaDetail = (photo) => {
        setMediaDetailPhoto(photo);
        setMediaDetailForm({
            caption: photo.caption || '',
            category: photo.category || 'Team Event',
            event: photo.event || '',
            eventDate: photo.eventDate || '',
            altText: photo.altText || '',
            status: photo.status || 'published'
        });
        setMediaDetailError('');
    };

    const handleCloseMediaDetail = () => {
        setMediaDetailPhoto(null);
        setMediaDetailError('');
    };

    const handleSaveMediaDetail = async (e) => {
        e.preventDefault();
        if (!mediaDetailPhoto) return;
        if (mediaDetailForm.status === 'published' && !mediaDetailForm.altText.trim()) {
            setMediaDetailError('Alt text is mandatory for published photos to ensure accessibility.');
            return;
        }

        setIsSavingMediaDetail(true);
        setMediaDetailError('');

        try {
            const res = await fetch(`/api/admin/gallery/${mediaDetailPhoto.id}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(mediaDetailForm)
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                fetchGallery();
                fetchActivity();
                setMediaDetailPhoto(prev => ({ ...prev, ...mediaDetailForm }));
                setMediaDetailError('');
            } else {
                setMediaDetailError(data.message || 'Failed to update photo details.');
            }
        } catch (err) {
            setMediaDetailError('Connection error while updating photo details.');
        } finally {
            setIsSavingMediaDetail(false);
        }
    };

    const handleReplaceMediaImage = async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !mediaDetailPhoto) return;

        const valid = ['image/jpeg', 'image/png', 'image/webp'];
        if (!valid.includes(file.type)) {
            setMediaDetailError('Invalid file format. Please upload JPG, PNG, or WEBP.');
            return;
        }

        setIsReplacingMediaImage(true);
        setMediaDetailError('');

        const formData = new FormData();
        formData.append('photo', file);

        try {
            const res = await fetch(`/api/admin/gallery/${mediaDetailPhoto.id}/replace`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success && data.item) {
                fetchGallery();
                fetchActivity();
                setMediaDetailPhoto(data.item);
                if (replaceFileInputRef.current) replaceFileInputRef.current.value = '';
            } else {
                setMediaDetailError(data.message || 'Failed to replace image.');
            }
        } catch (err) {
            setMediaDetailError('Network error while replacing image.');
        } finally {
            setIsReplacingMediaImage(false);
        }
    };

    const handleCopyMediaUrl = (photo) => {
        const fullUrl = window.location.origin + photo.imagePath;
        navigator.clipboard.writeText(fullUrl);
        setMediaCopyFeedback(true);
        setTimeout(() => setMediaCopyFeedback(false), 2500);
    };

    const handleConfirmBulkAction = (action) => {
        if (mediaSelectedIds.size === 0) return;
        setBulkActionModal({
            show: true,
            action,
            count: mediaSelectedIds.size
        });
    };

    const handleExecuteBulkAction = async () => {
        const { action } = bulkActionModal;
        if (!action || mediaSelectedIds.size === 0) return;

        setIsExecutingBulk(true);
        try {
            const res = await fetch('/api/admin/gallery/bulk-action', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    ids: Array.from(mediaSelectedIds),
                    action
                })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                setBulkActionModal({ show: false, action: '', count: 0 });
                setMediaSelectedIds(new Set());
                fetchGallery();
                fetchActivity();
            } else {
                alert(data.message || 'Failed to execute bulk action.');
            }
        } catch (err) {
            alert('Connection error during bulk action.');
        } finally {
            setIsExecutingBulk(false);
        }
    };

    // --------------------------------------------------------------------------
    // PHASE 2: SETTINGS HANDLERS
    // --------------------------------------------------------------------------
    const handleSaveProfile = async (e) => {
        e.preventDefault();
        setIsSavingProfile(true);
        setProfileMsg({ type: '', text: '' });

        try {
            const res = await fetch('/api/admin/me/profile', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    displayName: profileName.trim(),
                    email: profileEmail.trim()
                })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success && data.user) {
                setCurrentUser(data.user);
                saveSession(token, data.user);
                setProfileMsg({ type: 'success', text: 'Profile updated successfully!' });
                setTimeout(() => setProfileMsg({ type: '', text: '' }), 4000);
            } else {
                setProfileMsg({ type: 'danger', text: data.message || 'Failed to update profile.' });
            }
        } catch (err) {
            setProfileMsg({ type: 'danger', text: 'Connection error while saving profile.' });
        } finally {
            setIsSavingProfile(false);
        }
    };

    const handleChangeProfilePassword = async (e) => {
        e.preventDefault();
        setProfilePassMsg({ type: '', text: '' });

        if (profileNewPass.length < 12) {
            setProfilePassMsg({ type: 'danger', text: 'New password must be at least 12 characters.' });
            return;
        }
        if (profileNewPass !== profileConfPass) {
            setProfilePassMsg({ type: 'danger', text: 'New passwords do not match.' });
            return;
        }

        setIsChangingProfilePass(true);
        try {
            const res = await fetch('/api/admin/change-password', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    currentPassword: profileCurPass,
                    newPassword: profileNewPass,
                    confirmNewPassword: profileConfPass
                })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                setProfilePassMsg({ type: 'success', text: 'Password changed successfully!' });
                setProfileCurPass('');
                setProfileNewPass('');
                setProfileConfPass('');
                setTimeout(() => setProfilePassMsg({ type: '', text: '' }), 5000);
            } else {
                setProfilePassMsg({ type: 'danger', text: data.message || 'Failed to change password.' });
            }
        } catch (err) {
            setProfilePassMsg({ type: 'danger', text: 'Connection error while changing password.' });
        } finally {
            setIsChangingProfilePass(false);
        }
    };

    const handleSignOutAllDevices = async () => {
        setIsSigningOutAll(true);
        try {
            const res = await fetch('/api/admin/auth/signout-all', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                logout();
            } else {
                alert(data.message || 'Failed to sign out of all devices.');
                setIsSigningOutAll(false);
            }
        } catch (err) {
            alert('Connection error.');
            setIsSigningOutAll(false);
        }
    };

    const handleAddNotificationEmail = () => {
        const trimmed = newEmailInput.trim();
        if (!trimmed || !trimmed.includes('@')) return;
        const curEmails = settings.notificationEmails || [];
        if (!curEmails.includes(trimmed)) {
            setSettings(prev => ({ ...prev, notificationEmails: [...curEmails, trimmed] }));
            setNewEmailInput('');
        }
    };

    const handleRemoveNotificationEmail = (idx) => {
        setSettings(prev => ({
            ...prev,
            notificationEmails: (prev.notificationEmails || []).filter((_, i) => i !== idx)
        }));
    };

    const handleAddDepartment = () => {
        const trimmed = newDeptInput.trim();
        if (!trimmed) return;
        const list = settings.departments || [];
        if (!list.includes(trimmed)) {
            setSettings(prev => ({ ...prev, departments: [...list, trimmed] }));
            setNewDeptInput('');
        }
    };

    const handleRemoveDepartment = (idx) => {
        setSettings(prev => ({
            ...prev,
            departments: (prev.departments || []).filter((_, i) => i !== idx)
        }));
    };

    const handleAddLocation = () => {
        const trimmed = newLocInput.trim();
        if (!trimmed) return;
        const list = settings.locations || [];
        if (!list.includes(trimmed)) {
            setSettings(prev => ({ ...prev, locations: [...list, trimmed] }));
            setNewLocInput('');
        }
    };

    const handleRemoveLocation = (idx) => {
        setSettings(prev => ({
            ...prev,
            locations: (prev.locations || []).filter((_, i) => i !== idx)
        }));
    };

    const handleAddJobType = () => {
        const trimmed = newJobTypeInput.trim();
        if (!trimmed) return;
        const list = settings.jobTypes || [];
        if (!list.includes(trimmed)) {
            setSettings(prev => ({ ...prev, jobTypes: [...list, trimmed] }));
            setNewJobTypeInput('');
        }
    };

    const handleRemoveJobType = (idx) => {
        setSettings(prev => ({
            ...prev,
            jobTypes: (prev.jobTypes || []).filter((_, i) => i !== idx)
        }));
    };

    const handleSaveCareersSettings = async () => {
        setIsSavingSettings(true);
        setSettingsMsg({ type: '', text: '' });

        try {
            const res = await fetch('/api/admin/careers/settings', {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(settings)
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                setSettings(data.settings);
                setSettingsMsg({ type: 'success', text: 'Careers settings saved successfully!' });
                fetchActivity();
                setTimeout(() => setSettingsMsg({ type: '', text: '' }), 4000);
            } else {
                setSettingsMsg({ type: 'danger', text: data.message || 'Failed to save settings.' });
            }
        } catch (err) {
            setSettingsMsg({ type: 'danger', text: 'Connection error while saving settings.' });
        } finally {
            setIsSavingSettings(false);
        }
    };

    const handleSendTestEmail = async (e) => {
        e.preventDefault();
        if (!testEmailTarget.trim()) return;

        setIsSendingTestEmail(true);
        setTestEmailMsg({ type: '', text: '' });

        try {
            const res = await fetch('/api/admin/careers/test-email', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ to: testEmailTarget.trim() })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.success) {
                setTestEmailMsg({ type: 'success', text: data.message || 'Test email sent successfully!' });
                fetchActivity();
            } else {
                setTestEmailMsg({ type: 'danger', text: data.message || 'Failed to send test email.' });
            }
        } catch (err) {
            setTestEmailMsg({ type: 'danger', text: 'Connection error while sending test email.' });
        } finally {
            setIsSendingTestEmail(false);
        }
    };

    const handleExportCsv = async () => {
        setIsExportingCsv(true);
        setExportCsvMsg({ type: '', text: '' });

        try {
            const res = await fetch('/api/admin/careers/export-csv', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!res.ok) {
                const data = await res.json().catch(() => ({}));
                throw new Error(data.message || `Export failed (${res.status})`);
            }
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            a.download = `vrm_applications_${new Date().toISOString().slice(0, 10)}.csv`;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
                window.URL.revokeObjectURL(url);
                if (a.parentNode) a.parentNode.removeChild(a);
            }, 1000);
            setExportCsvMsg({ type: 'success', text: 'Applications CSV downloaded successfully.' });
            fetchActivity();
            setTimeout(() => setExportCsvMsg({ type: '', text: '' }), 4000);
        } catch (err) {
            setExportCsvMsg({ type: 'danger', text: err.message || 'Failed to export CSV.' });
        } finally {
            setIsExportingCsv(false);
        }
    };

    // --------------------------------------------------------------------------
    // STATS COMPUTATION
    // --------------------------------------------------------------------------
    const jobStats = {
        total: jobs.length,
        published: jobs.filter(j => j.status === 'published').length,
        draft: jobs.filter(j => j.status === 'draft').length,
        closed: jobs.filter(j => j.status === 'closed').length
    };

    const appStats = {
        total: applications.length,
        new: applications.filter(a => a.status === 'new').length,
        reviewed: applications.filter(a => a.status === 'reviewed').length,
        shortlisted: applications.filter(a => a.status === 'shortlisted').length,
        rejected: applications.filter(a => a.status === 'rejected').length
    };

    const galleryStats = {
        total: gallery.length,
        published: gallery.filter(g => g.status === 'published').length,
        hidden: gallery.filter(g => g.status === 'hidden').length,
        approvals: gallery.filter(g => g.status === 'hidden').length // Pending / approvals
    };

    const departmentSuggestions = dedupeSuggestions(
        jobs.map(j => j.department),
        settings?.departments,
        ['Engineering', 'AI & Machine Learning', 'Product & Design', 'Marketing & Sales', 'Operations', 'Human Resources', 'Customer Success']
    );
    const locationSuggestions = dedupeSuggestions(
        jobs.map(j => j.location),
        settings?.locations,
        ['Bengaluru', 'Madurai', 'Remote']
    );
    const categorySuggestions = dedupeSuggestions(
        gallery.map(g => g.category),
        ['Fun Friday', 'Festival', 'Team Event', 'Office']
    );
    const eventSuggestions = dedupeSuggestions(
        gallery.map(g => g.event)
    );

    const totalStorageBytes = gallery.reduce((acc, g) => acc + (g.fileSize || 0), 0);
    const formatBytes = (bytes) => {
        if (!bytes || bytes === 0) return '0 KB';
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    };

    const filteredMedia = gallery.filter(photo => {
        if (mediaStatusFilter !== 'all' && photo.status !== mediaStatusFilter) return false;
        if (mediaCategoryFilter !== 'All' && photo.category !== mediaCategoryFilter) return false;
        if (mediaSearch.trim()) {
            const q = mediaSearch.toLowerCase().trim();
            const cap = (photo.caption || '').toLowerCase();
            const alt = (photo.altText || '').toLowerCase();
            if (!cap.includes(q) && !alt.includes(q)) return false;
        }
        return true;
    }).sort((a, b) => {
        if (mediaSortOrder === 'oldest') {
            return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
        }
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

    // --------------------------------------------------------------------------
    // FILTER LOGIC
    // --------------------------------------------------------------------------
    const searchLower = globalSearch.toLowerCase().trim();

    // Filtered Gallery
    const filteredGallery = gallery.filter(photo => {
        // Sub-tab filter
        if (gallerySubTab === 'approvals' && photo.status !== 'hidden') return false;
        if (gallerySubTab === 'published' && photo.status !== 'published') return false;
        if (gallerySubTab === 'hidden' && photo.status !== 'hidden') return false;

        // Category filter
        if (galleryCategoryFilter !== 'all' && photo.category !== galleryCategoryFilter) return false;

        // Date filter
        if (galleryDateFilter !== 'all') {
            const photoDate = new Date(photo.eventDate || photo.createdAt || 0);
            const now = new Date();
            if (galleryDateFilter === '7d' && (now - photoDate) > 7 * 86400000) return false;
            if (galleryDateFilter === '30d' && (now - photoDate) > 30 * 86400000) return false;
            if (galleryDateFilter === 'year' && photoDate.getFullYear() !== now.getFullYear()) return false;
        }

        // Global / Caption search
        if (searchLower) {
            const matchCaption = (photo.caption || '').toLowerCase().includes(searchLower);
            const matchAlt = (photo.altText || '').toLowerCase().includes(searchLower);
            const matchCat = (photo.category || '').toLowerCase().includes(searchLower);
            if (!matchCaption && !matchAlt && !matchCat) return false;
        }

        return true;
    });

    // Filtered Jobs
    const filteredJobs = jobs.filter(job => {
        if (jobFilterStatus !== 'all' && job.status !== jobFilterStatus) return false;
        if (searchLower) {
            const matchTitle = (job.title || '').toLowerCase().includes(searchLower);
            const matchDept = (job.department || '').toLowerCase().includes(searchLower);
            const matchLoc = (job.location || '').toLowerCase().includes(searchLower);
            if (!matchTitle && !matchDept && !matchLoc) return false;
        }
        return true;
    });

    // Filtered Applications
    const filteredApplications = applications.filter(app => {
        if (appFilterStatus !== 'all' && app.status !== appFilterStatus) return false;
        if (searchLower) {
            const matchName = (app.fullName || '').toLowerCase().includes(searchLower);
            const matchRole = (app.position || '').toLowerCase().includes(searchLower);
            const matchEmail = (app.email || '').toLowerCase().includes(searchLower);
            const matchPhone = (app.phone || '').toLowerCase().includes(searchLower);
            if (!matchName && !matchRole && !matchEmail && !matchPhone) return false;
        }
        return true;
    });

    // Filtered Admins
    const filteredAdmins = adminUsers.filter(adm => {
        if (searchLower) {
            const matchUser = (adm.username || '').toLowerCase().includes(searchLower);
            const matchName = (adm.displayName || '').toLowerCase().includes(searchLower);
            const matchEmail = (adm.email || '').toLowerCase().includes(searchLower);
            if (!matchUser && !matchName && !matchEmail) return false;
        }
        return true;
    });

    const isSuperAdmin = currentUser?.role === 'superadmin';
    const userInitials = (() => {
        const name = (currentUser?.displayName || currentUser?.username || 'Admin').trim();
        const parts = name.split(/\s+/);
        if (parts.length >= 2 && parts[0] && parts[1]) {
            return (parts[0][0] + parts[1][0]).toUpperCase();
        }
        return name.slice(0, 2).toUpperCase();
    })();

    if (authChecking) {
        return (
            <div className="d-flex align-items-center justify-content-center" style={{ minHeight: '100vh', background: '#090d16' }}>
                <div className="spinner-border text-primary" role="status">
                    <span className="visually-hidden">Loading...</span>
                </div>
            </div>
        );
    }

    // --------------------------------------------------------------------------
    // VIEW: RESET PASSWORD (From email link)
    // --------------------------------------------------------------------------
    if (isResetPasswordPath || (resetTokenParam && !isAuthenticated)) {
        return (
            <div className="vrm-admin-auth-page">
                <Helmet>
                    <title>Reset Password | VRM AI Technology</title>
                    <meta name="robots" content="noindex, nofollow" />
                </Helmet>

                <div className="vrm-admin-auth-card">
                    <img src="/assets/images/logo/logo-header.webp" alt="VRM AI Technology" className="vrm-admin-auth-logo" />
                    <h1 className="vrm-admin-auth-title">Reset Admin Password</h1>
                    <p className="vrm-admin-auth-subtitle">Choose a secure new password (min 12 characters)</p>

                    {resetStatus.message && (
                        <div className={`alert ${resetStatus.type === 'success' ? 'alert-success' : 'alert-danger'} py-2 px-3 small rounded-3 mb-4`}>
                            <i className={`fas ${resetStatus.type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'} me-2`}></i>
                            {resetStatus.message}
                        </div>
                    )}

                    {resetStatus.type === 'success' ? (
                        <div className="text-center">
                            <Link to="/admin/careers" className="vrm-admin-auth-submit-btn">
                                Proceed to Sign In
                            </Link>
                        </div>
                    ) : (
                        <form onSubmit={handleResetSubmit}>
                            {!resetTokenParam && (
                                <div className="mb-3">
                                    <label className="vrm-admin-auth-label">Reset Token</label>
                                    <input
                                        type="text"
                                        className="vrm-admin-auth-input"
                                        placeholder="Paste token from email"
                                        value={resetToken}
                                        onChange={(e) => setResetToken(e.target.value)}
                                        required
                                    />
                                </div>
                            )}

                            <div className="mb-3">
                                <label className="vrm-admin-auth-label">New Password (min 12 chars)</label>
                                <div className="vrm-password-input-wrap">
                                    <input
                                        type={showResetNewPassword ? "text" : "password"}
                                        className="vrm-admin-auth-input"
                                        placeholder="Enter strong new password"
                                        value={resetNewPass}
                                        onChange={(e) => setResetNewPass(e.target.value)}
                                        required
                                        minLength={12}
                                    />
                                    <button
                                        type="button"
                                        className="vrm-password-eye-btn"
                                        onClick={() => setShowResetNewPassword(prev => !prev)}
                                        aria-label={showResetNewPassword ? "Hide password" : "Show password"}
                                        title={showResetNewPassword ? "Hide password" : "Show password"}
                                    >
                                        <i className={`fas ${showResetNewPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                                    </button>
                                </div>
                            </div>

                            <div className="mb-4">
                                <label className="vrm-admin-auth-label">Confirm New Password</label>
                                <div className="vrm-password-input-wrap">
                                    <input
                                        type={showResetConfirmPassword ? "text" : "password"}
                                        className="vrm-admin-auth-input"
                                        placeholder="Repeat new password"
                                        value={resetConfirmPass}
                                        onChange={(e) => setResetConfirmPass(e.target.value)}
                                        required
                                        minLength={12}
                                    />
                                    <button
                                        type="button"
                                        className="vrm-password-eye-btn"
                                        onClick={() => setShowResetConfirmPassword(prev => !prev)}
                                        aria-label={showResetConfirmPassword ? "Hide password" : "Show password"}
                                        title={showResetConfirmPassword ? "Hide password" : "Show password"}
                                    >
                                        <i className={`fas ${showResetConfirmPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                                    </button>
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={isResetting}
                                className="vrm-admin-auth-submit-btn"
                            >
                                {isResetting ? 'Saving Password...' : 'Save New Password'}
                            </button>
                        </form>
                    )}

                    <div className="vrm-admin-auth-footer">
                        <Link to="/admin/careers" className="vrm-admin-auth-back-link">
                            <i className="far fa-arrow-left"></i> Back to sign in
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    // --------------------------------------------------------------------------
    // VIEW: UNAUTHENTICATED (Sign In / Forgot Password)
    // --------------------------------------------------------------------------
    if (!isAuthenticated) {
        return (
            <div className="vrm-admin-auth-page">
                <Helmet>
                    <title>{showForgotPassword ? 'Forgot Password | VRM AI Technology' : 'Careers Admin Login | VRM AI Technology'}</title>
                    <meta name="robots" content="noindex, nofollow" />
                </Helmet>

                <div className="vrm-admin-auth-card">
                    <img src="/assets/images/logo/logo-header.webp" alt="VRM AI Technology" className="vrm-admin-auth-logo" />
                    <h1 className="vrm-admin-auth-title">{showForgotPassword ? 'Reset Password' : 'Careers Admin'}</h1>
                    <p className="vrm-admin-auth-subtitle">
                        {showForgotPassword ? 'Reset your admin password' : 'Sign in to manage openings, candidates & gallery'}
                    </p>

                    {loginError && !showForgotPassword && (
                        <div className="alert alert-danger py-2 px-3 small rounded-3 mb-4">
                            <i className="fas fa-exclamation-circle me-2"></i>
                            {loginError}
                        </div>
                    )}

                    {forgotStatus.message && showForgotPassword && (
                        <div className={`alert ${forgotStatus.type === 'success' ? 'alert-success' : 'alert-danger'} py-2 px-3 small rounded-3 mb-4`}>
                            <i className={`fas ${forgotStatus.type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'} me-2`}></i>
                            {forgotStatus.message}
                        </div>
                    )}

                    {showForgotPassword ? (
                        <form onSubmit={handleForgotSubmit}>
                            <div className="mb-4">
                                <label className="vrm-admin-auth-label">Username or Registered Email</label>
                                <input
                                    type="text"
                                    className="vrm-admin-auth-input"
                                    placeholder="e.g. admin or contactus@vrmaitechnology.com"
                                    value={forgotIdentifier}
                                    onChange={(e) => setForgotIdentifier(e.target.value)}
                                    required
                                    autoFocus
                                />
                                <div className="text-muted small mt-2" style={{ fontSize: '12px', color: '#94a3b8' }}>
                                    A secure password reset link (valid for 30 minutes) will be emailed to you.
                                </div>
                            </div>

                            <button
                                type="submit"
                                disabled={isSendingForgot}
                                className="vrm-admin-auth-submit-btn mb-3"
                            >
                                {isSendingForgot ? 'Sending Reset Link...' : 'Send Reset Link'}
                            </button>

                            <div className="text-center mt-3">
                                <button
                                    type="button"
                                    className="vrm-admin-auth-back-link"
                                    onClick={() => {
                                        setShowForgotPassword(false);
                                        setForgotStatus({ type: '', message: '' });
                                    }}
                                >
                                    <i className="far fa-arrow-left"></i> Back to sign in
                                </button>
                            </div>
                        </form>
                    ) : (
                        <form onSubmit={handleLoginSubmit}>
                            <div className="mb-3">
                                <label className="vrm-admin-auth-label">Username or Email</label>
                                <input
                                    type="text"
                                    className="vrm-admin-auth-input"
                                    placeholder="Enter admin username or email"
                                    value={loginUser}
                                    onChange={(e) => setLoginUser(e.target.value)}
                                    required
                                    autoFocus
                                />
                            </div>

                            <div className="mb-2">
                                <div className="vrm-admin-auth-password-row">
                                    <label className="vrm-admin-auth-label mb-0">Password</label>
                                    <button
                                        type="button"
                                        className="vrm-admin-auth-forgot-link"
                                        onClick={() => {
                                            setShowForgotPassword(true);
                                            setLoginError('');
                                        }}
                                    >
                                        Forgot password?
                                    </button>
                                </div>
                                <div className="vrm-password-input-wrap">
                                    <input
                                        type={showLoginPassword ? "text" : "password"}
                                        className="vrm-admin-auth-input"
                                        placeholder="Enter password"
                                        value={loginPass}
                                        onChange={(e) => setLoginPass(e.target.value)}
                                        required
                                    />
                                    <button
                                        type="button"
                                        className="vrm-password-eye-btn"
                                        onClick={() => setShowLoginPassword(prev => !prev)}
                                        aria-label={showLoginPassword ? "Hide password" : "Show password"}
                                        title={showLoginPassword ? "Hide password" : "Show password"}
                                    >
                                        <i className={`fas ${showLoginPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                                    </button>
                                </div>
                            </div>

                            <div className="vrm-admin-auth-checkbox-wrap">
                                <input
                                    type="checkbox"
                                    id="rememberMe"
                                    checked={rememberMe}
                                    onChange={(e) => setRememberMe(e.target.checked)}
                                />
                                <label className="vrm-admin-auth-checkbox-label" htmlFor="rememberMe">
                                    Keep me logged in
                                </label>
                            </div>

                            <button
                                type="submit"
                                disabled={isLoggingIn}
                                className="vrm-admin-auth-submit-btn"
                            >
                                {isLoggingIn ? 'Signing In...' : 'Sign In'}
                            </button>
                        </form>
                    )}

                    <div className="vrm-admin-auth-footer">
                        <Link to="/careers" className="vrm-admin-auth-back-link">
                            <i className="far fa-arrow-left"></i> Back to public site
                        </Link>
                    </div>
                </div>
            </div>
        );
    }

    // --------------------------------------------------------------------------
    // VIEW: AUTHENTICATED REDESIGNED DASHBOARD
    // --------------------------------------------------------------------------
    return (
        <div className="vrm-admin-root admin-careers">
            <Helmet>
                <title>Careers Admin | VRM AI Technology</title>
                <meta name="robots" content="noindex, nofollow" />
            </Helmet>

            {/* Mobile Drawer Overlay */}
            {sidebarOpen && (
                <div className="vrm-admin-sidebar-overlay" onClick={() => setSidebarOpen(false)} />
            )}

            {/* ============================================================== */}
            {/* 1. LEFT FIXED SIDEBAR (~270px)                                */}
            {/* ============================================================== */}
            <aside className={`vrm-admin-sidebar ${sidebarOpen ? 'open' : ''}`}>
                <div>
                    {/* Brand Logo */}
                    <Link to="/" className="vrm-admin-sidebar-brand">
                        <img src="/assets/images/logo/logo-header.webp" alt="VRM AI™" style={{ height: '34px', objectFit: 'contain' }} />
                    </Link>

                    {/* Nav Items */}
                    <div className="vrm-admin-sidebar-nav">
                        {/* Admin Dashboard */}
                        <button
                            type="button"
                            className={`vrm-admin-nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('dashboard'); setSidebarOpen(false); }}
                        >
                            <span className="vrm-admin-nav-label">
                                <i className="fas fa-th-large vrm-admin-nav-icon"></i>
                                <span>Admin Dashboard</span>
                            </span>
                        </button>

                        {/* Job Openings */}
                        <button
                            type="button"
                            className={`vrm-admin-nav-item ${activeTab === 'jobs' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('jobs'); setSidebarOpen(false); }}
                        >
                            <span className="vrm-admin-nav-label">
                                <i className="fas fa-briefcase vrm-admin-nav-icon"></i>
                                <span>Job Openings</span>
                            </span>
                            <span className="vrm-admin-nav-badge">{jobStats.total}</span>
                        </button>

                        {/* Life at VRM */}
                        <button
                            type="button"
                            className={`vrm-admin-nav-item ${activeTab === 'gallery' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('gallery'); setSidebarOpen(false); }}
                        >
                            <span className="vrm-admin-nav-label">
                                <i className="fas fa-images vrm-admin-nav-icon"></i>
                                <span>Life at VRM</span>
                            </span>
                            <span className="vrm-admin-nav-badge">{galleryStats.total}</span>
                        </button>

                        {/* Media Library */}
                        <button
                            type="button"
                            className={`vrm-admin-nav-item ${activeTab === 'media' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('media'); setSidebarOpen(false); }}
                        >
                            <span className="vrm-admin-nav-label">
                                <i className="fas fa-photo-video vrm-admin-nav-icon"></i>
                                <span>Media Library</span>
                            </span>
                            <span className="vrm-admin-nav-badge">{gallery.length}</span>
                        </button>

                        {/* Career Page Preview */}
                        <button
                            type="button"
                            className={`vrm-admin-nav-item ${activeTab === 'preview' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('preview'); setSidebarOpen(false); }}
                        >
                            <span className="vrm-admin-nav-label">
                                <i className="fas fa-desktop vrm-admin-nav-icon"></i>
                                <span>Career Page Preview</span>
                            </span>
                        </button>

                        {/* Settings */}
                        <button
                            type="button"
                            className={`vrm-admin-nav-item ${activeTab === 'settings' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('settings'); setSidebarOpen(false); }}
                        >
                            <span className="vrm-admin-nav-label">
                                <i className="fas fa-cog vrm-admin-nav-icon"></i>
                                <span>Settings</span>
                            </span>
                        </button>

                        {/* Applications */}
                        <button
                            type="button"
                            className={`vrm-admin-nav-item ${activeTab === 'applications' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('applications'); setSidebarOpen(false); }}
                        >
                            <span className="vrm-admin-nav-label">
                                <i className="fas fa-file-alt vrm-admin-nav-icon"></i>
                                <span>Applications</span>
                            </span>
                            <span className="vrm-admin-nav-badge">
                                {appStats.new > 0 ? `${appStats.new} new` : appStats.total}
                            </span>
                        </button>

                        {/* Manage Admins (Superadmin only) */}
                        {isSuperAdmin && (
                            <button
                                type="button"
                                className={`vrm-admin-nav-item ${activeTab === 'admins' ? 'active' : ''}`}
                                onClick={() => { setActiveTab('admins'); setSidebarOpen(false); }}
                            >
                                <span className="vrm-admin-nav-label">
                                    <i className="fas fa-user-shield vrm-admin-nav-icon"></i>
                                    <span>Manage Admins</span>
                                </span>
                                <span className="vrm-admin-nav-badge">{adminUsers.length}</span>
                            </button>
                        )}
                    </div>
                </div>

                {/* Quick Actions */}
                <div className="vrm-admin-quick-actions">
                    <div className="vrm-admin-quick-title">Quick Actions</div>
                    <Link to="/careers" target="_blank" className="vrm-admin-btn-live-quick">
                        <i className="fas fa-external-link-alt"></i>
                        <span>View Live Site</span>
                    </Link>
                </div>
            </aside>

            {/* ============================================================== */}
            {/* 2. MAIN VIEWPORT                                               */}
            {/* ============================================================== */}
            <main className="vrm-admin-main">
                {/* Top Bar */}
                <header className="vrm-admin-topbar">
                    <div className="d-flex align-items-center gap-3">
                        <button
                            type="button"
                            className="vrm-admin-hamburger"
                            onClick={() => setSidebarOpen(prev => !prev)}
                            title="Toggle Menu"
                        >
                            <i className="fas fa-bars"></i>
                        </button>

                        <div className="vrm-admin-page-title-box">
                            <div className="vrm-admin-title-icon-tile">
                                <i className="fas fa-user-shield"></i>
                            </div>
                            <div>
                                <h1 className="h6 fw-bold mb-0 text-white" style={{ fontSize: '15px' }}>Careers Admin Panel</h1>
                                <small className="text-muted d-block" style={{ fontSize: '11px', marginTop: '-2px' }}>VRM AI Technology</small>
                            </div>
                        </div>
                    </div>

                    {/* Global Search Input */}
                    <div className="vrm-admin-topbar-center">
                        <div className="vrm-admin-search-box" onClick={() => searchInputRef.current?.focus()}>
                            <i className="fas fa-search vrm-admin-search-icon"></i>
                            <input
                                ref={searchInputRef}
                                type="text"
                                className="vrm-admin-search-input"
                                placeholder="Search photos, events, or admins..."
                                value={globalSearch}
                                onChange={(e) => setGlobalSearch(e.target.value)}
                            />
                            <span className="vrm-admin-search-shortcut">Ctrl + K</span>
                        </div>
                    </div>

                    {/* Right User Actions */}
                    <div className="vrm-admin-topbar-actions">
                        {/* View Live Careers Button */}
                        <a
                            href="/careers"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="vrm-admin-btn-live-header d-none d-md-inline-flex"
                            title="Open live public careers page in a new tab"
                        >
                            <i className="fas fa-external-link-alt"></i>
                            <span>View Live Careers</span>
                        </a>

                        {/* Notification Bell */}
                        <button
                            type="button"
                            className="vrm-admin-bell-btn"
                            title={appStats.new > 0 ? `${appStats.new} new application(s)` : 'No new notifications'}
                            onClick={() => {
                                setActiveTab('applications');
                                setAppFilterStatus('new');
                            }}
                        >
                            <i className="far fa-bell"></i>
                            {appStats.new > 0 && <span className="vrm-admin-bell-dot"></span>}
                        </button>

                        {/* User Menu Trigger */}
                        <div className="position-relative">
                            <div
                                className="vrm-admin-user-pill"
                                onClick={() => setShowUserDropdown(prev => !prev)}
                            >
                                <div className="vrm-admin-avatar-circle">
                                    {userInitials}
                                </div>
                                <div className="d-none d-sm-flex flex-column text-start" style={{ lineHeight: 1.2 }}>
                                    <span className="small fw-semibold text-white">
                                        {currentUser?.displayName || currentUser?.username || 'Admin'}
                                    </span>
                                    <span className="text-muted" style={{ fontSize: '10.5px' }}>
                                        {currentUser?.role === 'superadmin' ? 'Superadmin' : 'Admin'}
                                    </span>
                                </div>
                                <i className="fas fa-chevron-down text-muted ms-1" style={{ fontSize: '10px' }}></i>
                            </div>

                            {/* Dropdown Menu */}
                            {showUserDropdown && (
                                <div className="vrm-admin-user-menu">
                                    <div className="px-3 py-2 border-bottom border-secondary mb-1">
                                        <div className="fw-bold text-white small">{currentUser?.displayName || currentUser?.username}</div>
                                        <div className="text-muted" style={{ fontSize: '11px' }}>{currentUser?.email}</div>
                                        <span className={`badge ${isSuperAdmin ? 'bg-danger' : 'bg-primary'} mt-1 text-uppercase`} style={{ fontSize: '9px' }}>
                                            {currentUser?.role || 'admin'}
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        className="vrm-admin-menu-item"
                                        onClick={() => {
                                            setShowUserDropdown(false);
                                            setActiveTab('settings');
                                            setSettingsSubTab('profile');
                                        }}
                                    >
                                        <i className="fas fa-user-cog text-muted"></i>
                                        <span>Account Settings</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="vrm-admin-menu-item"
                                        onClick={() => {
                                            setShowUserDropdown(false);
                                            setChangePassStatus({ type: '', message: '' });
                                            setShowChangePassModal(true);
                                        }}
                                    >
                                        <i className="fas fa-key text-muted"></i>
                                        <span>Change Password</span>
                                    </button>
                                    <button
                                        type="button"
                                        className="vrm-admin-menu-item danger"
                                        onClick={logout}
                                    >
                                        <i className="fas fa-sign-out-alt"></i>
                                        <span>Logout</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                {/* Temporary Password Warning Banner */}
                {currentUser?.forcePasswordChange && (
                    <div className="alert alert-warning mb-0 border-0 rounded-0 py-2 px-4 d-flex justify-content-between align-items-center">
                        <div className="small">
                            <i className="fas fa-shield-alt text-warning me-2"></i>
                            <strong>Temporary Password:</strong> Please set a new password (min 12 chars) to secure your account.
                        </div>
                        <button
                            className="btn btn-warning btn-sm fw-bold px-3 py-1"
                            onClick={() => {
                                setChangePassStatus({ type: '', message: '' });
                                setShowChangePassModal(true);
                            }}
                        >
                            Change Password
                        </button>
                    </div>
                )}

                {/* Content Container */}
                <div className="vrm-admin-content">

                    {/* ============================================================== */}
                    {/* TAB: LIFE AT VRM (PHOTO GALLERY) - EXACT MOCKUP MATCH          */}
                    {/* ============================================================== */}
                    {activeTab === 'gallery' && (
                        <>
                            {/* 3. Hero Banner with Abstract Illustration */}
                            <div className="vrm-admin-hero-banner">
                                <div className="vrm-admin-hero-content">
                                    <h1 className="vrm-admin-hero-title">
                                        Life at <span className="text-cyan-gradient">VRM</span>
                                    </h1>
                                    <p className="vrm-admin-hero-desc">
                                        Manage, review, and publish employee moments on the VRM website.
                                    </p>
                                </div>

                                {/* Abstract Geometric / Camera Illustration (Strictly zero photos of people) */}
                                <div className="vrm-admin-hero-graphic" aria-hidden="true">
                                    <div className="vrm-abstract-frame frame-1"></div>
                                    <div className="vrm-abstract-frame frame-2"></div>
                                    <div className="vrm-abstract-frame frame-3"></div>
                                    <div className="vrm-abstract-camera-badge">
                                        <i className="fas fa-camera"></i>
                                    </div>
                                </div>
                            </div>

                            {/* 4. Stat Cards with Sparkline Waves */}
                            <div className="vrm-admin-stats-grid">
                                {/* Total Photos */}
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile blue">
                                            <i className="far fa-images"></i>
                                        </div>
                                        <div>
                                            <div className="vrm-stat-label">Total Photos</div>
                                            <div className="vrm-stat-value">{galleryStats.total}</div>
                                        </div>
                                    </div>
                                    <svg className="vrm-stat-sparkline" viewBox="0 0 100 40" fill="none">
                                        <path d="M0 34 Q 25 38, 45 22 T 80 12 T 100 24" stroke="#3b82f6" strokeWidth="2.5" strokeLinecap="round" />
                                    </svg>
                                </div>

                                {/* Published (Live) */}
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile green">
                                            <i className="far fa-check-circle"></i>
                                        </div>
                                        <div>
                                            <div className="vrm-stat-label">Published (Live)</div>
                                            <div className="vrm-stat-value green">{galleryStats.published}</div>
                                        </div>
                                    </div>
                                    <svg className="vrm-stat-sparkline" viewBox="0 0 100 40" fill="none">
                                        <path d="M0 32 Q 30 36, 50 18 T 85 8 T 100 20" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" />
                                    </svg>
                                </div>

                                {/* Hidden */}
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile slate">
                                            <i className="far fa-eye-slash"></i>
                                        </div>
                                        <div>
                                            <div className="vrm-stat-label">Hidden</div>
                                            <div className="vrm-stat-value">{galleryStats.hidden}</div>
                                        </div>
                                    </div>
                                    <svg className="vrm-stat-sparkline" viewBox="0 0 100 40" fill="none">
                                        <path d="M0 26 Q 35 24, 60 32 T 100 22" stroke="#94a3b8" strokeWidth="2.5" strokeLinecap="round" />
                                    </svg>
                                </div>
                            </div>

                            {/* 5. Employee Privacy Notice Bar */}
                            <div className="vrm-admin-privacy-bar">
                                <i className="fas fa-shield-alt"></i>
                                <div>
                                    <strong>Employee Privacy Notice:</strong> Only upload photos of employees who have explicitly agreed to their photo being published on the public website.
                                </div>
                            </div>

                            {/* 6. Gallery Section Controls Card */}
                            <div className="vrm-admin-controls-card">
                                {/* Top Tab Pills & Upload Button */}
                                <div className="vrm-gallery-tabs-row">
                                    <div className="vrm-gallery-pill-nav">
                                        <button
                                            type="button"
                                            className={`vrm-gallery-pill-btn ${gallerySubTab === 'approvals' ? 'active' : ''}`}
                                            onClick={() => setGallerySubTab('approvals')}
                                        >
                                            <i className="far fa-images"></i>
                                            <span>Photo Approvals ({galleryStats.approvals})</span>
                                        </button>
                                        <button
                                            type="button"
                                            className={`vrm-gallery-pill-btn ${gallerySubTab === 'published' ? 'active' : ''}`}
                                            onClick={() => setGallerySubTab('published')}
                                        >
                                            <i className="far fa-check-circle"></i>
                                            <span>Published ({galleryStats.published})</span>
                                        </button>
                                        <button
                                            type="button"
                                            className={`vrm-gallery-pill-btn ${gallerySubTab === 'hidden' ? 'active' : ''}`}
                                            onClick={() => setGallerySubTab('hidden')}
                                        >
                                            <i className="far fa-eye-slash"></i>
                                            <span>Hidden ({galleryStats.hidden})</span>
                                        </button>
                                        <button
                                            type="button"
                                            className={`vrm-gallery-pill-btn ${gallerySubTab === 'all' ? 'active' : ''}`}
                                            onClick={() => setGallerySubTab('all')}
                                        >
                                            <i className="fas fa-layer-group"></i>
                                            <span>All ({galleryStats.total})</span>
                                        </button>
                                    </div>

                                    <button
                                        type="button"
                                        className="vrm-btn-primary-upload"
                                        onClick={handleOpenUploadModal}
                                    >
                                        <i className="fas fa-cloud-upload-alt"></i>
                                        <span>Upload Photo</span>
                                    </button>
                                </div>

                                {/* Filter Toolbar Row */}
                                <div className="vrm-filter-toolbar-row">
                                    <div className="vrm-filter-left-group">
                                        {/* In-tab search */}
                                        <div className="vrm-filter-search-box">
                                            <i className="fas fa-search vrm-filter-search-icon"></i>
                                            <input
                                                type="text"
                                                className="vrm-filter-search-input"
                                                placeholder="Search by caption or event..."
                                                value={globalSearch}
                                                onChange={(e) => setGlobalSearch(e.target.value)}
                                            />
                                        </div>

                                        {/* Category Dropdown */}
                                        <select
                                            className="vrm-filter-select"
                                            value={galleryCategoryFilter}
                                            onChange={(e) => setGalleryCategoryFilter(e.target.value)}
                                        >
                                            <option value="all">All Categories</option>
                                            {categorySuggestions.map(cat => (
                                                <option key={cat} value={cat}>{cat}</option>
                                            ))}
                                        </select>

                                        {/* Dates Dropdown */}
                                        <select
                                            className="vrm-filter-select"
                                            value={galleryDateFilter}
                                            onChange={(e) => setGalleryDateFilter(e.target.value)}
                                        >
                                            <option value="all">All Dates</option>
                                            <option value="7d">Last 7 Days</option>
                                            <option value="30d">Last 30 Days</option>
                                            <option value="year">This Year</option>
                                        </select>
                                    </div>

                                    {/* View Toggle */}
                                    <div className="vrm-view-toggle-group">
                                        <button
                                            type="button"
                                            className={`vrm-view-toggle-btn ${galleryViewMode === 'grid' ? 'active' : ''}`}
                                            onClick={() => setGalleryViewMode('grid')}
                                            title="Grid View"
                                        >
                                            <i className="fas fa-th-large"></i>
                                        </button>
                                        <button
                                            type="button"
                                            className={`vrm-view-toggle-btn ${galleryViewMode === 'list' ? 'active' : ''}`}
                                            onClick={() => setGalleryViewMode('list')}
                                            title="List View"
                                        >
                                            <i className="fas fa-list"></i>
                                        </button>
                                    </div>
                                </div>

                                {/* Bulk Action Bar (when photos are selected) */}
                                {selectedPhotoIds.size > 0 && (
                                    <div className="mt-3 p-2 bg-dark rounded-3 border border-secondary d-flex align-items-center justify-content-between flex-wrap gap-2">
                                        <div className="small text-white ps-2">
                                            <i className="fas fa-check-square text-primary me-2"></i>
                                            <strong>{selectedPhotoIds.size}</strong> photo(s) selected
                                        </div>
                                        <div className="d-flex gap-2">
                                            <button className="btn btn-sm btn-success" onClick={handleBulkPublish}>
                                                <i className="fas fa-check me-1"></i> Publish Selected
                                            </button>
                                            <button className="btn btn-sm btn-secondary" onClick={handleBulkHide}>
                                                <i className="fas fa-eye-slash me-1"></i> Hide Selected
                                            </button>
                                            <button className="btn btn-sm btn-danger" onClick={handleBulkDelete}>
                                                <i className="fas fa-trash-alt me-1"></i> Delete Selected
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Table or Grid View */}
                            <div className="vrm-admin-table-card">
                                {isLoadingGallery ? (
                                    <div className="text-center py-5">
                                        <div className="spinner-border text-primary spinner-border-sm me-2" role="status"></div>
                                        <span className="text-muted">Loading photos...</span>
                                    </div>
                                ) : filteredGallery.length === 0 ? (
                                    /* Empty State as in Mockup */
                                    <div className="vrm-empty-state-box">
                                        <div className="vrm-empty-icon-wrap">
                                            <i className="far fa-images"></i>
                                        </div>
                                        <div className="vrm-empty-title">No photos uploaded yet</div>
                                        <div className="vrm-empty-desc">
                                            Upload photos to share employee moments on the VRM website.
                                        </div>
                                        <button
                                            type="button"
                                            className="vrm-btn-primary-upload d-inline-flex mx-auto"
                                            onClick={handleOpenUploadModal}
                                        >
                                            <i className="fas fa-cloud-upload-alt"></i>
                                            <span>Upload Photo</span>
                                        </button>
                                    </div>
                                ) : galleryViewMode === 'list' ? (
                                    /* List Table View */
                                    <div className="table-responsive">
                                        <table className="vrm-dark-table">
                                            <thead>
                                                <tr>
                                                    <th style={{ width: '40px' }}>
                                                        <input
                                                            type="checkbox"
                                                            className="vrm-checkbox-custom"
                                                            checked={selectedPhotoIds.size === filteredGallery.length && filteredGallery.length > 0}
                                                            onChange={() => toggleSelectAllPhotos(filteredGallery)}
                                                        />
                                                    </th>
                                                    <th style={{ width: '50px' }}>#</th>
                                                    <th style={{ width: '100px' }}>Thumbnail</th>
                                                    <th>Caption & Alt Text</th>
                                                    <th>Category</th>
                                                    <th>Event Date</th>
                                                    <th>Status</th>
                                                    <th className="text-end pe-3" style={{ minWidth: '150px' }}>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {filteredGallery.map((item, idx) => {
                                                    const isChecked = selectedPhotoIds.has(item.id);
                                                    return (
                                                        <tr key={item.id} style={{ background: isChecked ? 'rgba(59, 130, 246, 0.08)' : undefined }}>
                                                            <td>
                                                                <input
                                                                    type="checkbox"
                                                                    className="vrm-checkbox-custom"
                                                                    checked={isChecked}
                                                                    onChange={() => toggleSelectPhoto(item.id)}
                                                                />
                                                            </td>
                                                            <td className="text-muted fw-bold small">
                                                                <div className="d-flex align-items-center gap-1">
                                                                    <span>{idx + 1}</span>
                                                                    <div className="btn-group-vertical btn-group-sm">
                                                                        <button
                                                                            type="button"
                                                                            className="btn btn-link p-0 text-muted"
                                                                            disabled={idx === 0}
                                                                            onClick={() => handleReorderPhoto(idx, -1)}
                                                                            style={{ lineHeight: 1, fontSize: '10px' }}
                                                                        >
                                                                            <i className="fas fa-caret-up"></i>
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            className="btn btn-link p-0 text-muted"
                                                                            disabled={idx === filteredGallery.length - 1}
                                                                            onClick={() => handleReorderPhoto(idx, 1)}
                                                                            style={{ lineHeight: 1, fontSize: '10px' }}
                                                                        >
                                                                            <i className="fas fa-caret-down"></i>
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td>
                                                                <img
                                                                    src={item.thumbPath || item.imagePath}
                                                                    alt={item.altText || item.caption}
                                                                    className="vrm-table-thumb"
                                                                />
                                                            </td>
                                                            <td>
                                                                <div className="fw-semibold text-white">{item.caption || 'No caption'}</div>
                                                                <small className="text-muted d-block mt-1">
                                                                    <i className="fas fa-universal-access text-info me-1"></i> {item.altText}
                                                                </small>
                                                            </td>
                                                            <td>
                                                                <span className="vrm-badge-cat">{item.category}</span>
                                                            </td>
                                                            <td className="small text-muted">
                                                                {item.eventDate || '—'}
                                                            </td>
                                                            <td>
                                                                <span className={`vrm-status-badge ${item.status === 'published' ? 'published' : 'hidden'}`}>
                                                                    <i className={`fas ${item.status === 'published' ? 'fa-check-circle' : 'fa-eye-slash'}`}></i>
                                                                    {item.status === 'published' ? 'Published' : 'Hidden'}
                                                                </span>
                                                            </td>
                                                            <td className="text-end pe-3" style={{ minWidth: '150px' }}>
                                                                <div className="vrm-action-btns justify-content-end">
                                                                    <button
                                                                        type="button"
                                                                        className={`vrm-action-icon-btn ${item.status === 'published' ? 'hide' : 'publish'}`}
                                                                        onClick={() => handleTogglePhotoPublish(item)}
                                                                        title={item.status === 'published' ? 'Hide Photo' : 'Approve & Publish'}
                                                                        aria-label={item.status === 'published' ? 'Hide Photo' : 'Approve & Publish'}
                                                                    >
                                                                        <i className={`fas ${item.status === 'published' ? 'fa-eye-slash' : 'fa-check'}`}></i>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="vrm-action-icon-btn edit"
                                                                        onClick={() => handleOpenEditPhotoModal(item)}
                                                                        title="Edit Details"
                                                                        aria-label="Edit Details"
                                                                    >
                                                                        <i className="far fa-edit"></i>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="vrm-action-icon-btn delete"
                                                                        onClick={() => setPhotoToDelete(item)}
                                                                        title="Delete Photo"
                                                                        aria-label="Delete Photo"
                                                                    >
                                                                        <i className="far fa-trash-alt"></i>
                                                                    </button>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    /* Grid View */
                                    <div className="vrm-photo-grid">
                                        {filteredGallery.map((item, idx) => (
                                            <div className="vrm-grid-photo-card" key={item.id}>
                                                <div className="vrm-grid-thumb-box">
                                                    <img
                                                        src={item.thumbPath || item.imagePath}
                                                        alt={item.altText || item.caption}
                                                        className="vrm-grid-thumb-img"
                                                    />
                                                    <span className="badge bg-dark bg-opacity-75 text-white position-absolute top-0 start-0 m-2 px-2 py-1 rounded-pill small">
                                                        {item.category}
                                                    </span>
                                                </div>
                                                <div className="p-3 d-flex flex-column justify-content-between flex-1">
                                                    <div>
                                                        <div className="fw-semibold text-white mb-1" style={{ fontSize: '14px' }}>
                                                            {item.caption || 'No caption'}
                                                        </div>
                                                        <small className="text-muted d-block" style={{ fontSize: '11px' }}>
                                                            {item.altText}
                                                        </small>
                                                    </div>
                                                    <div className="d-flex align-items-center justify-content-between mt-3 pt-2 border-top border-secondary">
                                                        <span className="small text-muted">{item.eventDate}</span>
                                                        <div className="vrm-action-btns">
                                                            <button
                                                                type="button"
                                                                className={`vrm-action-icon-btn ${item.status === 'published' ? 'hide' : 'publish'}`}
                                                                onClick={() => handleTogglePhotoPublish(item)}
                                                                title={item.status === 'published' ? 'Hide Photo' : 'Approve & Publish'}
                                                                aria-label={item.status === 'published' ? 'Hide Photo' : 'Approve & Publish'}
                                                            >
                                                                <i className={`fas ${item.status === 'published' ? 'fa-eye-slash' : 'fa-check'}`}></i>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="vrm-action-icon-btn edit"
                                                                onClick={() => handleOpenEditPhotoModal(item)}
                                                                title="Edit Details"
                                                                aria-label="Edit Details"
                                                            >
                                                                <i className="far fa-edit"></i>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="vrm-action-icon-btn delete"
                                                                onClick={() => setPhotoToDelete(item)}
                                                                title="Delete Photo"
                                                                aria-label="Delete Photo"
                                                            >
                                                                <i className="far fa-trash-alt"></i>
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {/* ============================================================== */}
                    {/* TAB: ADMIN DASHBOARD                                           */}
                    {/* ============================================================== */}
                    {activeTab === 'dashboard' && (
                        <>
                            {/* Welcome & Health Status Bar */}
                            <div className="vrm-dashboard-welcome-bar">
                                <div>
                                    <h2 className="h4 fw-bold text-white mb-1">
                                        Welcome back, {currentUser?.displayName || currentUser?.username || 'Admin'} 👋
                                    </h2>
                                    <p className="text-muted small mb-0">
                                        Real-time overview of recruitment openings, candidate applications, and team culture.
                                    </p>
                                </div>
                                <div className="d-flex align-items-center gap-2">
                                    {liveStatus.isLive ? (
                                        <div className="vrm-live-badge-pill operational">
                                            <span className="vrm-pulse-dot"></span>
                                            <span>Careers Site Live {liveStatus.latency !== null ? `(${liveStatus.latency}ms)` : ''}</span>
                                        </div>
                                    ) : (
                                        <div className="vrm-live-badge-pill failed">
                                            <i className="fas fa-exclamation-triangle"></i>
                                            <span>Status Check Failed</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            {/* 1. Four Stat Cards (Real Data Only) */}
                            <div className="vrm-admin-stats-grid mb-4">
                                {/* 1. Active Jobs */}
                                <div className="vrm-admin-stat-card" onClick={() => setActiveTab('jobs')} style={{ cursor: 'pointer' }} title="View Job Openings">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile blue">
                                            <i className="fas fa-briefcase"></i>
                                        </div>
                                        <div>
                                            <div className="vrm-stat-label">Active Jobs</div>
                                            <div className="vrm-stat-value">{jobStats.published} <small className="text-muted fs-6">/ {jobStats.total}</small></div>
                                        </div>
                                    </div>
                                    <svg className="vrm-stat-sparkline" viewBox="0 0 100 40" fill="none">
                                        <path d="M0 34 Q 25 38, 45 22 T 80 12 T 100 24" stroke="#3b82f6" strokeWidth="2.5" strokeLinecap="round" />
                                    </svg>
                                </div>

                                {/* 2. Total Applications */}
                                <div className="vrm-admin-stat-card" onClick={() => setActiveTab('applications')} style={{ cursor: 'pointer' }} title="View Applications">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile purple">
                                            <i className="fas fa-file-alt"></i>
                                        </div>
                                        <div>
                                            <div className="vrm-stat-label">Total Applications</div>
                                            <div className="vrm-stat-value">
                                                {appStats.total}
                                                {appStats.new > 0 && <span className="badge bg-danger rounded-pill fs-6 ms-2">{appStats.new} new</span>}
                                            </div>
                                        </div>
                                    </div>
                                    <svg className="vrm-stat-sparkline" viewBox="0 0 100 40" fill="none">
                                        <path d="M0 28 Q 30 36, 50 18 T 85 8 T 100 20" stroke="#8b5cf6" strokeWidth="2.5" strokeLinecap="round" />
                                    </svg>
                                </div>

                                {/* 3. Life at VRM Photos */}
                                <div className="vrm-admin-stat-card" onClick={() => setActiveTab('gallery')} style={{ cursor: 'pointer' }} title="View Life at VRM Gallery">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile green">
                                            <i className="far fa-images"></i>
                                        </div>
                                        <div>
                                            <div className="vrm-stat-label">Life at VRM Photos</div>
                                            <div className="vrm-stat-value green">{galleryStats.published} <small className="text-muted fs-6">Live</small></div>
                                        </div>
                                    </div>
                                    <svg className="vrm-stat-sparkline" viewBox="0 0 100 40" fill="none">
                                        <path d="M0 32 Q 30 36, 50 18 T 85 8 T 100 20" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" />
                                    </svg>
                                </div>

                                {/* 4. New Applications */}
                                <div className="vrm-admin-stat-card" onClick={() => { setActiveTab('applications'); setAppFilterStatus('new'); }} style={{ cursor: 'pointer' }} title="Filter New Applications">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile cyan">
                                            <i className="fas fa-user-clock"></i>
                                        </div>
                                        <div>
                                            <div className="vrm-stat-label">New Applications</div>
                                            <div className="vrm-stat-value" style={{ color: '#06b6d4' }}>
                                                {appStats.new} <small className="text-muted fs-6">Pending</small>
                                            </div>
                                        </div>
                                    </div>
                                    <svg className="vrm-stat-sparkline" viewBox="0 0 100 40" fill="none">
                                        <path d="M0 26 Q 35 24, 60 32 T 100 22" stroke="#06b6d4" strokeWidth="2.5" strokeLinecap="round" />
                                    </svg>
                                </div>

                                {/* 5. GA4 Career Page Views (Strictly real data; hidden if not configured) */}
                                {ga4Data?.configured && typeof ga4Data?.totalViews === 'number' && (
                                    <div className="vrm-admin-stat-card" title="Verified Google Analytics 4 page views">
                                        <div className="vrm-stat-left">
                                            <div className="vrm-stat-icon-tile purple">
                                                <i className="fas fa-chart-line"></i>
                                            </div>
                                            <div>
                                                <div className="vrm-stat-label">Careers Page Views</div>
                                                <div className="vrm-stat-value" style={{ color: '#a855f7' }}>
                                                    {ga4Data.totalViews.toLocaleString()} <small className="text-muted fs-6">30d</small>
                                                </div>
                                            </div>
                                        </div>
                                        <svg className="vrm-stat-sparkline" viewBox="0 0 100 40" fill="none">
                                            <path d="M0 20 Q 30 10, 60 25 T 100 15" stroke="#a855f7" strokeWidth="2.5" strokeLinecap="round" />
                                        </svg>
                                    </div>
                                )}
                            </div>

                            {/* Main Dashboard 2-Column Grid */}
                            <div className="vrm-dashboard-grid">
                                {/* Left Column: Post a Job & Life at VRM Upload */}
                                <div>
                                    {/* CARD 1: Post a Job Opening */}
                                    <div className="vrm-dash-card">
                                        <div className="vrm-dash-card-header">
                                            <div className="vrm-dash-card-title-group">
                                                <div className="vrm-dash-card-icon blue">
                                                    <i className="fas fa-briefcase"></i>
                                                </div>
                                                <div>
                                                    <h3 className="vrm-dash-card-title">Post a Job Opening</h3>
                                                    <p className="vrm-dash-card-sub">Publish directly to live /careers page or save as draft</p>
                                                </div>
                                            </div>
                                        </div>

                                        {dashJobMsg.text && (
                                            <div className={`alert alert-${dashJobMsg.type} py-2 px-3 small rounded-3 mb-3 d-flex align-items-center justify-content-between`}>
                                                <span>{dashJobMsg.text}</span>
                                                <button type="button" className="btn-close btn-close-white small p-0" onClick={() => setDashJobMsg({ type: '', text: '' })}></button>
                                            </div>
                                        )}

                                        <form onSubmit={(e) => { e.preventDefault(); handleSaveDashJob('published'); }}>
                                            {/* Job Title */}
                                            <div className="mb-3">
                                                <label className="vrm-admin-auth-label">Job Title *</label>
                                                <input
                                                    type="text"
                                                    className="vrm-admin-auth-input"
                                                    placeholder="e.g. Senior Machine Learning Engineer"
                                                    value={dashJobTitle}
                                                    onChange={(e) => setDashJobTitle(e.target.value)}
                                                    required
                                                />
                                            </div>

                                            {/* Department, Location, Job Type */}
                                            <div className="row g-2 mb-3">
                                                <div className="col-md-4">
                                                    <label className="vrm-admin-auth-label">Department</label>
                                                    <select
                                                        className="vrm-admin-auth-input"
                                                        value={dashJobDept}
                                                        onChange={(e) => setDashJobDept(e.target.value)}
                                                    >
                                                        {(settings?.departments?.length ? settings.departments : [
                                                            'Engineering',
                                                            'AI & Machine Learning',
                                                            'Product & Design',
                                                            'Marketing & Sales',
                                                            'Operations',
                                                            'Human Resources',
                                                            'Customer Success'
                                                        ]).map((d) => (
                                                            <option key={d} value={d}>{d}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="col-md-4">
                                                    <label className="vrm-admin-auth-label">Location</label>
                                                    <select
                                                        className="vrm-admin-auth-input"
                                                        value={dashJobLocation}
                                                        onChange={(e) => setDashJobLocation(e.target.value)}
                                                    >
                                                        {(settings?.locations?.length ? settings.locations : [
                                                            'Bengaluru',
                                                            'Madurai',
                                                            'Remote',
                                                            'Hybrid'
                                                        ]).map((loc) => (
                                                            <option key={loc} value={loc}>{loc}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div className="col-md-4">
                                                    <label className="vrm-admin-auth-label">Job Type</label>
                                                    <select
                                                        className="vrm-admin-auth-input"
                                                        value={dashJobType}
                                                        onChange={(e) => {
                                                            const val = e.target.value;
                                                            setDashJobType(val);
                                                            setDashJobTypeSchema(mapJobTypeToSchema(val));
                                                        }}
                                                    >
                                                        {(settings?.jobTypes?.length ? settings.jobTypes : [
                                                            'Full-time',
                                                            'Part-time',
                                                            'Contract',
                                                            'Internship'
                                                        ]).map((t) => (
                                                            <option key={t} value={t}>{t}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>

                                            {/* Schema Employment Type, Experience & Optional Salary */}
                                            <div className="row g-2 mb-3">
                                                <div className="col-md-6">
                                                    <label className="vrm-admin-auth-label">Schema Employment Type</label>
                                                    <select
                                                        className="vrm-admin-auth-input"
                                                        value={dashJobTypeSchema}
                                                        onChange={(e) => setDashJobTypeSchema(e.target.value)}
                                                    >
                                                        <option value="FULL_TIME">FULL_TIME</option>
                                                        <option value="PART_TIME">PART_TIME</option>
                                                        <option value="CONTRACTOR">CONTRACTOR</option>
                                                        <option value="TEMPORARY">TEMPORARY</option>
                                                        <option value="INTERN">INTERN</option>
                                                    </select>
                                                </div>
                                                <div className="col-md-6">
                                                    <label className="vrm-admin-auth-label">Experience</label>
                                                    <input
                                                        type="text"
                                                        className="vrm-admin-auth-input"
                                                        placeholder="e.g. Fresher, 0-1, 1-3, 3-5, 5+"
                                                        value={dashJobExperience}
                                                        onChange={(e) => setDashJobExperience(e.target.value)}
                                                    />
                                                </div>
                                            </div>

                                            {/* Optional Salary / Stipend */}
                                            <div className="mb-3 p-3 rounded-3" style={{ background: 'rgba(15, 23, 42, 0.5)', border: '1px solid rgba(255,255,255,0.08)' }}>
                                                <div className="d-flex align-items-center gap-3">
                                                    <button
                                                        type="button"
                                                        role="switch"
                                                        id="dashShowSalarySwitch"
                                                        aria-checked={dashShowSalary}
                                                        aria-label="Show Salary or Stipend"
                                                        className={`vrm-toggle-switch ${dashShowSalary ? 'on' : ''}`}
                                                        onClick={() => setDashShowSalary(prev => !prev)}
                                                    >
                                                        <span className="vrm-toggle-thumb" />
                                                    </button>
                                                    <label
                                                        htmlFor="dashShowSalarySwitch"
                                                        className="text-white small fw-semibold mb-0"
                                                        style={{ cursor: 'pointer' }}
                                                        onClick={() => setDashShowSalary(prev => !prev)}
                                                    >
                                                        Show Salary / Stipend (emits JSON-LD baseSalary)
                                                    </label>
                                                </div>
                                                {dashShowSalary && (
                                                    <div className="mt-3">
                                                        <div className="row g-2">
                                                            <div className="col-6 col-md-3">
                                                                <label className="vrm-admin-auth-label">Salary Min</label>
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    className="vrm-admin-auth-input"
                                                                    placeholder="e.g. 15000"
                                                                    value={dashSalaryMin}
                                                                    onChange={(e) => setDashSalaryMin(e.target.value)}
                                                                />
                                                            </div>
                                                            <div className="col-6 col-md-3">
                                                                <label className="vrm-admin-auth-label">Salary Max</label>
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    className="vrm-admin-auth-input"
                                                                    placeholder="e.g. 25000"
                                                                    value={dashSalaryMax}
                                                                    onChange={(e) => setDashSalaryMax(e.target.value)}
                                                                />
                                                            </div>
                                                            <div className="col-6 col-md-3">
                                                                <label className="vrm-admin-auth-label">Currency</label>
                                                                <input
                                                                    type="text"
                                                                    className="vrm-admin-auth-input"
                                                                    value={dashSalaryCurrency}
                                                                    onChange={(e) => setDashSalaryCurrency(e.target.value.toUpperCase())}
                                                                />
                                                            </div>
                                                            <div className="col-6 col-md-3">
                                                                <label className="vrm-admin-auth-label">Unit</label>
                                                                <select
                                                                    className="vrm-admin-auth-input"
                                                                    value={dashSalaryUnit}
                                                                    onChange={(e) => setDashSalaryUnit(e.target.value)}
                                                                >
                                                                    <option value="MONTH">MONTH</option>
                                                                    <option value="YEAR">YEAR</option>
                                                                </select>
                                                            </div>
                                                        </div>
                                                        <div className="text-muted mt-2" style={{ fontSize: '12px' }}>
                                                            Only enter real salary/stipend. Leave off if not disclosed.
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Job Description (Rich Text) */}
                                            <div className="mb-3">
                                                <label className="vrm-admin-auth-label">Job Description *</label>
                                                <div className="vrm-rich-toolbar">
                                                    <button type="button" className="vrm-rich-btn" onClick={() => handleFormatDesc('bold')} title="Bold">
                                                        <b>B</b>
                                                    </button>
                                                    <button type="button" className="vrm-rich-btn" onClick={() => handleFormatDesc('italic')} title="Italic">
                                                        <i>I</i>
                                                    </button>
                                                    <button type="button" className="vrm-rich-btn" onClick={() => handleFormatDesc('underline')} title="Underline">
                                                        <u>U</u>
                                                    </button>
                                                    <span className="text-secondary opacity-25 mx-1">|</span>
                                                    <button type="button" className="vrm-rich-btn" onClick={() => handleFormatDesc('insertUnorderedList')} title="Bullet List">
                                                        <i className="fas fa-list-ul"></i>
                                                    </button>
                                                    <button type="button" className="vrm-rich-btn" onClick={() => handleFormatDesc('insertOrderedList')} title="Numbered List">
                                                        <i className="fas fa-list-ol"></i>
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="vrm-rich-btn"
                                                        onClick={() => {
                                                            const url = prompt('Enter link URL:');
                                                            if (url) handleFormatDesc('createLink', url);
                                                        }}
                                                        title="Insert Link"
                                                    >
                                                        <i className="fas fa-link"></i>
                                                    </button>
                                                </div>
                                                <div
                                                    ref={dashEditorRef}
                                                    contentEditable
                                                    className="vrm-rich-editor"
                                                    data-placeholder="Enter role responsibilities, team impact, and required qualifications..."
                                                    onInput={() => {
                                                        if (dashEditorRef.current) {
                                                            setDashJobDesc(dashEditorRef.current.innerHTML);
                                                        }
                                                    }}
                                                />
                                            </div>

                                            {/* Requirements Chips */}
                                            <div className="mb-3">
                                                <label className="vrm-admin-auth-label">Requirements & Qualifications</label>
                                                <div className="d-flex gap-2">
                                                    <input
                                                        type="text"
                                                        className="vrm-admin-auth-input"
                                                        placeholder="e.g. 3+ years experience with Python & LLMs"
                                                        value={dashReqInput}
                                                        onChange={(e) => setDashReqInput(e.target.value)}
                                                        onKeyDown={(e) => {
                                                            if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                handleAddDashRequirement();
                                                            }
                                                        }}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="vrm-btn-draft"
                                                        onClick={handleAddDashRequirement}
                                                    >
                                                        <i className="fas fa-plus me-1"></i> Add
                                                    </button>
                                                </div>
                                                {dashRequirements.length > 0 && (
                                                    <div className="vrm-chips-wrap">
                                                        {dashRequirements.map((req, idx) => (
                                                            <span key={idx} className="vrm-chip-item">
                                                                <span>{req}</span>
                                                                <i
                                                                    className="fas fa-times vrm-chip-close"
                                                                    onClick={() => handleRemoveDashRequirement(idx)}
                                                                    title="Remove requirement"
                                                                ></i>
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Action Buttons */}
                                            <div className="d-flex justify-content-between align-items-center mt-4 pt-2 border-top border-secondary border-opacity-25">
                                                <button
                                                    type="button"
                                                    className="vrm-btn-draft"
                                                    onClick={() => handleSaveDashJob('draft')}
                                                    disabled={isSavingDashJob}
                                                >
                                                    <i className="fas fa-save me-2"></i>
                                                    {isSavingDashJob ? 'Saving...' : 'Save as Draft'}
                                                </button>
                                                <button
                                                    type="submit"
                                                    className="vrm-btn-publish"
                                                    disabled={isSavingDashJob}
                                                >
                                                    <i className="fas fa-paper-plane me-2"></i>
                                                    {isSavingDashJob ? 'Publishing...' : 'Publish Job'}
                                                </button>
                                            </div>
                                        </form>
                                    </div>

                                    {/* CARD 2: Life at VRM - Upload Photos */}
                                    <div className="vrm-dash-card">
                                        <div className="vrm-dash-card-header">
                                            <div className="vrm-dash-card-title-group">
                                                <div className="vrm-dash-card-icon green">
                                                    <i className="fas fa-camera"></i>
                                                </div>
                                                <div>
                                                    <h3 className="vrm-dash-card-title">Life at VRM - Upload Photos</h3>
                                                    <p className="vrm-dash-card-sub">Publish employee moments, hackathons, and celebrations</p>
                                                </div>
                                            </div>
                                        </div>

                                        {dashUploadMsg.text && (
                                            <div className={`alert alert-${dashUploadMsg.type} py-2 px-3 small rounded-3 mb-3 d-flex align-items-center justify-content-between`}>
                                                <span>{dashUploadMsg.text}</span>
                                                <button type="button" className="btn-close btn-close-white small p-0" onClick={() => setDashUploadMsg({ type: '', text: '' })}></button>
                                            </div>
                                        )}

                                        {/* Drag and Drop Zone */}
                                        <div
                                            className={`vrm-dropzone-box ${isDraggingFiles ? 'dragging' : ''}`}
                                            onDragOver={(e) => { e.preventDefault(); setIsDraggingFiles(true); }}
                                            onDragLeave={() => setIsDraggingFiles(false)}
                                            onDrop={(e) => {
                                                e.preventDefault();
                                                setIsDraggingFiles(false);
                                                if (e.dataTransfer.files) handleAddFiles(e.dataTransfer.files);
                                            }}
                                            onClick={() => dashFileInputRef.current?.click()}
                                        >
                                            <i className="fas fa-cloud-upload-alt text-primary mb-2" style={{ fontSize: '36px' }}></i>
                                            <div className="fw-semibold text-white mb-1">Drag and drop employee photos here, or click to browse</div>
                                            <div className="text-muted small">JPG, PNG, WEBP • Max 5 MB each • Up to 10 files per batch</div>
                                            <input
                                                ref={dashFileInputRef}
                                                type="file"
                                                multiple
                                                accept="image/jpeg,image/png,image/webp"
                                                onChange={(e) => {
                                                    handleAddFiles(e.target.files);
                                                    e.target.value = '';
                                                }}
                                                style={{ display: 'none' }}
                                            />
                                        </div>

                                        {/* Apply to all photos (shown when 2+ files selected) */}
                                        {dashUploadFiles.length >= 2 && (
                                            <div className="vrm-apply-all-bar mt-3 p-3 rounded-3" style={{ background: '#0b1220', border: '1px solid rgba(255,255,255,0.1)' }}>
                                                <div className="row g-2 align-items-end">
                                                    <div className="col-12 col-md-4">
                                                        <label className="vrm-admin-auth-label">Caption for all photos</label>
                                                        <input
                                                            type="text"
                                                            className="vrm-admin-auth-input"
                                                            placeholder="Shared caption..."
                                                            value={dashBulkCaption}
                                                            onChange={(e) => setDashBulkCaption(e.target.value)}
                                                        />
                                                    </div>
                                                    <div className="col-12 col-md-5">
                                                        <label className="vrm-admin-auth-label">Alt text for all photos</label>
                                                        <input
                                                            type="text"
                                                            className="vrm-admin-auth-input"
                                                            placeholder="Shared alt text (auto-numbered)..."
                                                            value={dashBulkAltText}
                                                            onChange={(e) => setDashBulkAltText(e.target.value)}
                                                        />
                                                    </div>
                                                    <div className="col-12 col-md-3 d-flex flex-column gap-2">
                                                        <label className="d-flex align-items-center gap-2 text-light small mb-0" style={{ cursor: 'pointer' }}>
                                                            <input
                                                                type="checkbox"
                                                                className="vrm-checkbox-custom"
                                                                checked={dashBulkOverwrite}
                                                                onChange={(e) => setDashBulkOverwrite(e.target.checked)}
                                                            />
                                                            <span>Overwrite existing</span>
                                                        </label>
                                                        <button
                                                            type="button"
                                                            className="btn btn-outline-primary btn-sm"
                                                            style={{ width: 'auto', alignSelf: 'flex-start' }}
                                                            onClick={handleApplyBulkDash}
                                                        >
                                                            Apply to all
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* Per-file Preview Grid with Caption & Alt Text */}
                                        {dashUploadFiles.length > 0 && (
                                            <div className="vrm-batch-preview-grid mt-3">
                                                {dashUploadFiles.map((f) => (
                                                    <div key={f.id} className={`vrm-batch-preview-card ${f.status}`}>
                                                        <div className="vrm-batch-thumb-wrap">
                                                            {f.previewUrl ? (
                                                                <img src={f.previewUrl} alt={f.name} />
                                                            ) : (
                                                                <div className="vrm-batch-thumb-placeholder">
                                                                    <i className="fas fa-file-exclamation text-danger"></i>
                                                                </div>
                                                            )}
                                                            <button
                                                                type="button"
                                                                className="vrm-batch-remove-btn"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleRemoveDashFile(f.id);
                                                                }}
                                                                aria-label={`Remove ${f.name}`}
                                                                title="Remove photo"
                                                            >
                                                                <i className="fas fa-times"></i>
                                                            </button>
                                                            <span className={`vrm-batch-status-pill ${f.status}`}>
                                                                {f.status === 'uploading' ? 'Uploading...' : f.status === 'uploaded' ? 'Uploaded' : f.status === 'failed' ? 'Failed' : 'Ready'}
                                                            </span>
                                                        </div>
                                                        <div className="vrm-batch-card-body">
                                                            <div className="text-truncate text-muted small mb-2" title={f.name}>
                                                                {f.name} ({(f.size / (1024 * 1024)).toFixed(2)} MB)
                                                            </div>
                                                            {f.error && (
                                                                <div className="text-danger small mb-2">{f.error}</div>
                                                            )}
                                                            <input
                                                                type="text"
                                                                className="vrm-admin-auth-input mb-2"
                                                                placeholder="Caption (optional)"
                                                                value={f.caption}
                                                                disabled={f.status === 'uploaded' || f.status === 'failed'}
                                                                onChange={(e) => handleUpdateDashFileField(f.id, 'caption', e.target.value)}
                                                            />
                                                            <input
                                                                type="text"
                                                                className="vrm-admin-auth-input"
                                                                placeholder="Alt text (required for SEO) *"
                                                                value={f.altText}
                                                                disabled={f.status === 'uploaded' || f.status === 'failed'}
                                                                onChange={(e) => handleUpdateDashFileField(f.id, 'altText', e.target.value)}
                                                            />
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}

                                        {/* Compact metadata row */}
                                        <div className="row g-2 mt-2 mb-3">
                                            <div className="col-md-6">
                                                <label className="vrm-admin-auth-label">Category</label>
                                                <select
                                                    className="vrm-admin-auth-input"
                                                    value={dashCategory}
                                                    onChange={(e) => setDashCategory(e.target.value)}
                                                >
                                                    <option value="Team Event">Team Event</option>
                                                    <option value="Fun Friday">Fun Friday</option>
                                                    <option value="Hackathon">Hackathon</option>
                                                    <option value="Festival">Festival</option>
                                                    <option value="Office Life">Office Life</option>
                                                    <option value="Learning">Learning</option>
                                                </select>
                                            </div>
                                            <div className="col-md-6">
                                                <label className="vrm-admin-auth-label">Event Date</label>
                                                <input
                                                    type="date"
                                                    className="vrm-admin-auth-input"
                                                    value={dashEventDate}
                                                    onChange={(e) => setDashEventDate(e.target.value)}
                                                />
                                            </div>
                                        </div>

                                        <button
                                            type="button"
                                            className="vrm-btn-publish mt-2"
                                            style={{ width: 'auto' }}
                                            onClick={handleUploadDashPhotos}
                                            disabled={isUploadingDashPhotos || dashUploadFiles.length === 0}
                                        >
                                            <i className="fas fa-cloud-upload-alt me-2"></i>
                                            {isUploadingDashPhotos
                                                ? (dashUploadProgress.message || 'Processing photos...')
                                                : `Upload & Publish (${dashUploadFiles.length} photo${dashUploadFiles.length === 1 ? '' : 's'})`}
                                        </button>
                                    </div>
                                </div>

                                {/* Right Column: Live Website Status & Recent Activity */}
                                <div>
                                    {/* CARD 3: Live Website Status */}
                                    <div className="vrm-dash-card">
                                        <div className="vrm-dash-card-header">
                                            <div className="vrm-dash-card-title-group">
                                                <div className="vrm-dash-card-icon cyan">
                                                    <i className="fas fa-globe"></i>
                                                </div>
                                                <div>
                                                    <h3 className="vrm-dash-card-title">Live Website Status</h3>
                                                    <p className="vrm-dash-card-sub">Public careers endpoint health</p>
                                                </div>
                                            </div>
                                        </div>

                                        {liveStatus.isLive ? (
                                            <div className="vrm-live-badge-pill operational mb-3">
                                                <span className="vrm-pulse-dot"></span>
                                                <span>Careers Website Operational</span>
                                            </div>
                                        ) : (
                                            <div className="vrm-live-badge-pill failed mb-3">
                                                <i className="fas fa-exclamation-triangle"></i>
                                                <span>Status Check Failed</span>
                                            </div>
                                        )}

                                        <div className="vrm-status-metric-row">
                                            <span className="vrm-status-metric-label">Target URL</span>
                                            <span className="vrm-status-metric-val">vrmaitechnology.com/careers</span>
                                        </div>
                                        <div className="vrm-status-metric-row">
                                            <span className="vrm-status-metric-label">API Health</span>
                                            <span className="vrm-status-metric-val" style={{ color: liveStatus.isLive ? '#34d399' : '#f87171' }}>
                                                {liveStatus.isLive ? '200 OK' : 'Unavailable'}
                                            </span>
                                        </div>
                                        <div className="vrm-status-metric-row">
                                            <span className="vrm-status-metric-label">Response Time</span>
                                            <span className="vrm-status-metric-val">
                                                {liveStatus.latency !== null ? `${liveStatus.latency} ms` : 'Checking...'}
                                            </span>
                                        </div>
                                        <div className="vrm-status-metric-row">
                                            <span className="vrm-status-metric-label">Last Checked</span>
                                            <span className="vrm-status-metric-val">
                                                {liveStatus.lastChecked ? formatRelativeTime(liveStatus.lastChecked) : 'Just now'}
                                            </span>
                                        </div>

                                        <div className="d-flex flex-column gap-2 mt-4">
                                            <button
                                                type="button"
                                                className="vrm-btn-draft w-100 text-center"
                                                onClick={checkLiveStatus}
                                                disabled={liveStatus.checking}
                                            >
                                                <i className={`fas fa-sync-alt me-2 ${liveStatus.checking ? 'fa-spin' : ''}`}></i>
                                                {liveStatus.checking ? 'Checking...' : 'Check Status Again'}
                                            </button>
                                            <a
                                                href="/careers"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="vrm-btn-publish w-100 text-center text-decoration-none d-flex align-items-center justify-content-center"
                                            >
                                                <i className="fas fa-external-link-alt me-2"></i>
                                                <span>Visit Careers Website</span>
                                            </a>
                                        </div>
                                    </div>

                                    {/* CARD 4: Recent Activity */}
                                    <div className="vrm-dash-card">
                                        <div className="vrm-dash-card-header">
                                            <div className="vrm-dash-card-title-group">
                                                <div className="vrm-dash-card-icon purple">
                                                    <i className="fas fa-history"></i>
                                                </div>
                                                <div>
                                                    <h3 className="vrm-dash-card-title">Recent Activity</h3>
                                                    <p className="vrm-dash-card-sub">Latest recruitment & culture events</p>
                                                </div>
                                            </div>
                                        </div>

                                        {isLoadingActivity ? (
                                            <div className="text-center py-4 text-muted small">
                                                <div className="spinner-border spinner-border-sm text-primary me-2"></div>
                                                Loading activity...
                                            </div>
                                        ) : recentActivity.length === 0 ? (
                                            <div className="text-center py-4 text-muted small">
                                                No recent activity recorded yet.
                                            </div>
                                        ) : (
                                            <div>
                                                {recentActivity.slice(0, 5).map((item) => (
                                                    <div key={item.id} className="vrm-activity-item-row">
                                                        <div className={`vrm-activity-badge-tile ${item.type || 'info'}`}>
                                                            <i className={
                                                                item.type === 'job'
                                                                    ? 'fas fa-briefcase'
                                                                    : item.type === 'photo'
                                                                    ? 'fas fa-camera'
                                                                    : item.type === 'application'
                                                                    ? 'fas fa-file-alt'
                                                                    : 'fas fa-info-circle'
                                                            }></i>
                                                        </div>
                                                        <div className="flex-grow-1">
                                                            <div className="vrm-activity-text">{item.text}</div>
                                                            <div className="vrm-activity-meta">
                                                                <span className="text-light fw-medium">{item.admin || 'System'}</span> • {formatRelativeTime(item.timestamp)}
                                                            </div>
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </>
                    )}

                    {/* ============================================================== */}
                    {/* TAB: JOB OPENINGS                                              */}
                    {/* ============================================================== */}
                    {activeTab === 'jobs' && (
                        <>
                            <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
                                <div>
                                    <h2 className="h4 fw-bold text-white mb-1">Job Openings Management</h2>
                                    <p className="text-muted small mb-0">Publish, modify, and track career opportunities live on the website.</p>
                                </div>
                                <button
                                    type="button"
                                    className="vrm-btn-primary-upload"
                                    onClick={handleOpenAddJobModal}
                                >
                                    <i className="fas fa-plus"></i>
                                    <span>Post New Job</span>
                                </button>
                            </div>

                            {/* Metric Cards */}
                            <div className="vrm-admin-stats-grid mb-4">
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile blue"><i className="fas fa-briefcase"></i></div>
                                        <div>
                                            <div className="vrm-stat-label">Total Openings</div>
                                            <div className="vrm-stat-value">{jobStats.total}</div>
                                        </div>
                                    </div>
                                </div>
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile green"><i className="far fa-check-circle"></i></div>
                                        <div>
                                            <div className="vrm-stat-label">Published (Live)</div>
                                            <div className="vrm-stat-value green">{jobStats.published}</div>
                                        </div>
                                    </div>
                                </div>
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile purple"><i className="far fa-edit"></i></div>
                                        <div>
                                            <div className="vrm-stat-label">Drafts</div>
                                            <div className="vrm-stat-value">{jobStats.draft}</div>
                                        </div>
                                    </div>
                                </div>
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile slate"><i className="fas fa-archive"></i></div>
                                        <div>
                                            <div className="vrm-stat-label">Closed</div>
                                            <div className="vrm-stat-value">{jobStats.closed}</div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Control Card */}
                            <div className="vrm-admin-controls-card mb-4">
                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                                    <div className="vrm-gallery-pill-nav">
                                        <button
                                            className={`vrm-gallery-pill-btn ${jobFilterStatus === 'all' ? 'active' : ''}`}
                                            onClick={() => setJobFilterStatus('all')}
                                        >
                                            All ({jobs.length})
                                        </button>
                                        <button
                                            className={`vrm-gallery-pill-btn ${jobFilterStatus === 'published' ? 'active' : ''}`}
                                            onClick={() => setJobFilterStatus('published')}
                                        >
                                            Published ({jobStats.published})
                                        </button>
                                        <button
                                            className={`vrm-gallery-pill-btn ${jobFilterStatus === 'draft' ? 'active' : ''}`}
                                            onClick={() => setJobFilterStatus('draft')}
                                        >
                                            Drafts ({jobStats.draft})
                                        </button>
                                        <button
                                            className={`vrm-gallery-pill-btn ${jobFilterStatus === 'closed' ? 'active' : ''}`}
                                            onClick={() => setJobFilterStatus('closed')}
                                        >
                                            Closed ({jobStats.closed})
                                        </button>
                                    </div>

                                    <div className="vrm-filter-search-box">
                                        <i className="fas fa-search vrm-filter-search-icon"></i>
                                        <input
                                            type="text"
                                            className="vrm-filter-search-input"
                                            placeholder="Search openings..."
                                            value={globalSearch}
                                            onChange={(e) => setGlobalSearch(e.target.value)}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Jobs Table */}
                            <div className="vrm-admin-table-card">
                                {isLoadingJobs ? (
                                    <div className="text-center py-5">
                                        <div className="spinner-border text-primary spinner-border-sm me-2" role="status"></div>
                                        <span className="text-muted">Loading job openings...</span>
                                    </div>
                                ) : filteredJobs.length === 0 ? (
                                    <div className="vrm-empty-state-box">
                                        <div className="vrm-empty-icon-wrap"><i className="fas fa-briefcase"></i></div>
                                        <div className="vrm-empty-title">No job openings found</div>
                                        <div className="vrm-empty-desc">Create your first role to start attracting talent.</div>
                                        <button className="vrm-btn-primary-upload d-inline-flex mx-auto" onClick={handleOpenAddJobModal}>
                                            <i className="fas fa-plus"></i> Post New Job
                                        </button>
                                    </div>
                                ) : (
                                    <div className="table-responsive">
                                        <table className="vrm-dark-table">
                                            <thead>
                                                <tr>
                                                    <th>Role Title</th>
                                                    <th>Department</th>
                                                    <th>Location</th>
                                                    <th>Type</th>
                                                    <th>Status</th>
                                                    <th>Posted Date</th>
                                                    <th className="text-end pe-3" style={{ minWidth: '150px' }}>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {filteredJobs.map(job => (
                                                    <tr key={job.id}>
                                                        <td>
                                                            <div className="fw-bold text-white">{job.title}</div>
                                                            <small className="text-muted font-monospace">/careers/{job.slug}</small>
                                                        </td>
                                                        <td><span className="vrm-badge-cat">{job.department}</span></td>
                                                        <td><i className="far fa-map-marker-alt text-muted me-1"></i> {job.location}</td>
                                                        <td>{job.employmentType}</td>
                                                        <td>
                                                            <select
                                                                className="vrm-filter-select py-1 px-2"
                                                                value={job.status}
                                                                onChange={(e) => handleQuickJobStatusChange(job.id, e.target.value)}
                                                                style={{ fontSize: '12px' }}
                                                            >
                                                                <option value="published">Published</option>
                                                                <option value="draft">Draft</option>
                                                                <option value="closed">Closed</option>
                                                            </select>
                                                        </td>
                                                        <td className="small text-muted">
                                                            {job.postedAt ? new Date(job.postedAt).toLocaleDateString() : '—'}
                                                        </td>
                                                        <td className="text-end pe-3" style={{ minWidth: '150px' }}>
                                                            <div className="vrm-action-btns justify-content-end">
                                                                <Link
                                                                    to={`/careers/${job.slug}`}
                                                                    target="_blank"
                                                                    className="vrm-action-icon-btn preview"
                                                                    title="Preview Live Job Posting"
                                                                    aria-label="Preview Live Job Posting"
                                                                >
                                                                    <i className="far fa-external-link"></i>
                                                                </Link>
                                                                <button
                                                                    type="button"
                                                                    className="vrm-action-icon-btn edit"
                                                                    onClick={() => handleOpenEditJobModal(job)}
                                                                    title="Edit Job Opening"
                                                                    aria-label="Edit Job Opening"
                                                                >
                                                                    <i className="far fa-edit"></i>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="vrm-action-icon-btn delete"
                                                                    onClick={() => setJobToDelete(job)}
                                                                    title="Delete Job Opening"
                                                                    aria-label="Delete Job Opening"
                                                                >
                                                                    <i className="far fa-trash-alt"></i>
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {/* ============================================================== */}
                    {/* TAB: MEDIA LIBRARY                                             */}
                    {/* ============================================================== */}
                    {activeTab === 'media' && (
                        <>
                            {/* Header */}
                            <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
                                <div>
                                    <div className="d-flex align-items-center gap-3">
                                        <h2 className="h4 fw-bold text-white mb-0">Media Library</h2>
                                        <span className="vrm-media-storage-pill">
                                            <i className="fas fa-database me-1 text-info"></i>
                                            {gallery.length} photos • {formatBytes(totalStorageBytes)} storage used
                                        </span>
                                    </div>
                                    <p className="text-muted small mb-0 mt-1">Manage team culture photography, verify alt texts, and maintain gallery assets.</p>
                                </div>
                                <div className="d-flex align-items-center gap-2">
                                    <button
                                        type="button"
                                        className="vrm-btn-primary-upload"
                                        onClick={handleOpenUploadModal}
                                    >
                                        <i className="fas fa-cloud-upload-alt"></i>
                                        <span>Upload Photo</span>
                                    </button>
                                </div>
                            </div>

                            {/* Filter & Search Bar */}
                            <div className="vrm-admin-controls-card mb-4">
                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                                    {/* Status Pills */}
                                    <div className="vrm-gallery-pill-nav">
                                        <button
                                            type="button"
                                            className={`vrm-gallery-pill-btn ${mediaStatusFilter === 'all' ? 'active' : ''}`}
                                            onClick={() => setMediaStatusFilter('all')}
                                        >
                                            All ({gallery.length})
                                        </button>
                                        <button
                                            type="button"
                                            className={`vrm-gallery-pill-btn ${mediaStatusFilter === 'published' ? 'active' : ''}`}
                                            onClick={() => setMediaStatusFilter('published')}
                                        >
                                            Published ({gallery.filter(g => g.status === 'published').length})
                                        </button>
                                        <button
                                            type="button"
                                            className={`vrm-gallery-pill-btn ${mediaStatusFilter === 'hidden' ? 'active' : ''}`}
                                            onClick={() => setMediaStatusFilter('hidden')}
                                        >
                                            Hidden ({gallery.filter(g => g.status === 'hidden').length})
                                        </button>
                                    </div>

                                    {/* Category, Sort, and Search */}
                                    <div className="d-flex flex-wrap align-items-center gap-2">
                                        <select
                                            className="vrm-filter-select"
                                            value={mediaCategoryFilter}
                                            onChange={(e) => setMediaCategoryFilter(e.target.value)}
                                        >
                                            <option value="All">All Categories</option>
                                            {categorySuggestions.map(cat => (
                                                <option key={cat} value={cat}>{cat}</option>
                                            ))}
                                        </select>

                                        <select
                                            className="vrm-filter-select"
                                            value={mediaSortOrder}
                                            onChange={(e) => setMediaSortOrder(e.target.value)}
                                        >
                                            <option value="newest">Newest First</option>
                                            <option value="oldest">Oldest First</option>
                                        </select>

                                        <div className="vrm-filter-search-box">
                                            <i className="fas fa-search vrm-filter-search-icon"></i>
                                            <input
                                                type="text"
                                                className="vrm-filter-search-input"
                                                placeholder="Search caption / alt text..."
                                                value={mediaSearch}
                                                onChange={(e) => setMediaSearch(e.target.value)}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Bulk Selection Bar */}
                            <div className="vrm-bulk-toolbar d-flex flex-wrap justify-content-between align-items-center gap-3 mb-3 p-3 rounded-3" style={{ background: '#0f172a', border: '1px solid rgba(255,255,255,0.08)' }}>
                                <div className="d-flex align-items-center gap-3">
                                    <label className="d-flex align-items-center gap-2 text-white small cursor-pointer mb-0">
                                        <input
                                            type="checkbox"
                                            className="vrm-checkbox-custom"
                                            checked={mediaSelectedIds.size === filteredMedia.length && filteredMedia.length > 0}
                                            onChange={() => handleSelectAllMedia(filteredMedia)}
                                        />
                                        <span>Select All ({filteredMedia.length})</span>
                                    </label>
                                    {mediaSelectedIds.size > 0 && (
                                        <span className="badge bg-primary px-2 py-1 rounded-pill small">
                                            {mediaSelectedIds.size} selected
                                        </span>
                                    )}
                                </div>

                                {mediaSelectedIds.size > 0 && (
                                    <div className="d-flex align-items-center gap-2">
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-success d-flex align-items-center gap-1"
                                            onClick={() => handleConfirmBulkAction('publish')}
                                        >
                                            <i className="fas fa-check"></i>
                                            <span>Publish ({mediaSelectedIds.size})</span>
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-warning d-flex align-items-center gap-1"
                                            onClick={() => handleConfirmBulkAction('hide')}
                                        >
                                            <i className="fas fa-eye-slash"></i>
                                            <span>Hide ({mediaSelectedIds.size})</span>
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-danger d-flex align-items-center gap-1"
                                            onClick={() => handleConfirmBulkAction('delete')}
                                        >
                                            <i className="fas fa-trash-alt"></i>
                                            <span>Delete ({mediaSelectedIds.size})</span>
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Photos Grid */}
                            {filteredMedia.length === 0 ? (
                                <div className="vrm-empty-state-box">
                                    <div className="vrm-empty-icon-wrap"><i className="fas fa-photo-video"></i></div>
                                    <div className="vrm-empty-title">No media found</div>
                                    <div className="vrm-empty-desc">No photos match the selected status, category or search query.</div>
                                    <button className="vrm-btn-primary-upload d-inline-flex mx-auto" onClick={handleOpenUploadModal}>
                                        <i className="fas fa-cloud-upload-alt"></i> Upload New Photo
                                    </button>
                                </div>
                            ) : (
                                <div className="vrm-media-lib-grid">
                                    {filteredMedia.map(item => {
                                        const isSelected = mediaSelectedIds.has(item.id);
                                        const hasAlt = !!(item.altText && item.altText.trim());
                                        return (
                                            <div
                                                key={item.id}
                                                className={`vrm-media-lib-card ${isSelected ? 'selected' : ''}`}
                                            >
                                                {/* Selection Checkbox */}
                                                <div className="vrm-media-card-checkbox" onClick={(e) => e.stopPropagation()}>
                                                    <input
                                                        type="checkbox"
                                                        className="vrm-checkbox-custom"
                                                        checked={isSelected}
                                                        onChange={() => handleToggleSelectMedia(item.id)}
                                                    />
                                                </div>

                                                {/* Card Image Thumbnail */}
                                                <div
                                                    className="vrm-media-thumb-area"
                                                    onClick={() => handleOpenMediaDetail(item)}
                                                >
                                                    <img
                                                        src={item.thumbPath || item.imagePath}
                                                        alt={item.altText || item.caption || 'Team photo'}
                                                        className="vrm-media-img"
                                                        loading="lazy"
                                                    />
                                                    <span className={`vrm-media-status-badge ${item.status === 'published' ? 'published' : 'hidden'}`}>
                                                        {item.status === 'published' ? 'Published' : 'Hidden'}
                                                    </span>
                                                </div>

                                                {/* Card Meta & Details */}
                                                <div className="p-3" onClick={() => handleOpenMediaDetail(item)}>
                                                    <div className="d-flex align-items-center justify-content-between mb-1">
                                                        <span className="badge bg-secondary bg-opacity-50 text-light small px-2 py-0">
                                                            {item.category || 'Team'}
                                                        </span>
                                                        <span className="text-muted" style={{ fontSize: '11px' }}>
                                                            {formatBytes(item.fileSize)}
                                                        </span>
                                                    </div>
                                                    <div className="text-white fw-semibold text-truncate small mb-1" title={item.caption}>
                                                        {item.caption || 'Untitled photo'}
                                                    </div>
                                                    <div className="d-flex align-items-center justify-content-between text-muted" style={{ fontSize: '11px' }}>
                                                        <span>{item.eventDate || (item.createdAt ? new Date(item.createdAt).toLocaleDateString() : '—')}</span>
                                                        {hasAlt ? (
                                                            <span className="text-success" title="Alt text present"><i className="fas fa-check-circle"></i> Alt</span>
                                                        ) : (
                                                            <span className="text-warning" title="Missing alt text!"><i className="fas fa-exclamation-triangle"></i> No Alt</span>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </>
                    )}

                    {/* ============================================================== */}
                    {/* TAB: CAREER PAGE PREVIEW                                       */}
                    {/* ============================================================== */}
                    {activeTab === 'preview' && (
                        <>
                            <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
                                <div>
                                    <div className="d-flex align-items-center gap-2">
                                        <h2 className="h4 fw-bold text-white mb-0">Career Page Preview</h2>
                                        <span className="badge bg-warning text-dark fw-bold px-2 py-1 small">
                                            <i className="fas fa-lock me-1"></i> Admin Preview Mode
                                        </span>
                                    </div>
                                    <p className="text-muted small mb-0 mt-1">
                                        Live interactive viewport. Draft roles and hidden gallery moments are displayed with clear preview badges.
                                    </p>
                                </div>
                                <div className="d-flex align-items-center gap-2">
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-outline-secondary d-flex align-items-center gap-1"
                                        onClick={() => setPreviewKey(k => k + 1)}
                                        title="Reload Preview Frame"
                                    >
                                        <i className="fas fa-sync-alt"></i>
                                        <span>Refresh</span>
                                    </button>
                                    <a
                                        href="/careers?preview=true"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="vrm-btn-publish text-decoration-none d-inline-flex align-items-center gap-1"
                                    >
                                        <i className="fas fa-external-link-alt"></i>
                                        <span>Open in New Tab</span>
                                    </a>
                                </div>
                            </div>

                            {/* Viewport Control Bar */}
                            <div className="vrm-preview-toolbar d-flex flex-wrap justify-content-center align-items-center gap-2 mb-4 p-2 rounded-3" style={{ background: '#0b1220', border: '1px solid rgba(255,255,255,0.08)' }}>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${previewDevice === 'desktop' ? 'btn-primary' : 'btn-dark text-muted'} d-flex align-items-center gap-2 px-3`}
                                    onClick={() => setPreviewDevice('desktop')}
                                >
                                    <i className="fas fa-desktop"></i>
                                    <span>Desktop (1440px)</span>
                                </button>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${previewDevice === 'tablet' ? 'btn-primary' : 'btn-dark text-muted'} d-flex align-items-center gap-2 px-3`}
                                    onClick={() => setPreviewDevice('tablet')}
                                >
                                    <i className="fas fa-tablet-alt"></i>
                                    <span>Tablet (1024px)</span>
                                </button>
                                <button
                                    type="button"
                                    className={`btn btn-sm ${previewDevice === 'mobile' ? 'btn-primary' : 'btn-dark text-muted'} d-flex align-items-center gap-2 px-3`}
                                    onClick={() => setPreviewDevice('mobile')}
                                >
                                    <i className="fas fa-mobile-alt"></i>
                                    <span>Mobile (390px)</span>
                                </button>
                            </div>

                            {/* Preview Frame Container */}
                            <div className="vrm-preview-wrapper d-flex justify-content-center">
                                <div className={`vrm-preview-device-frame ${previewDevice}`}>
                                    <div className="vrm-preview-device-header d-flex align-items-center justify-content-between px-3 py-2">
                                        <div className="d-flex align-items-center gap-2">
                                            <span className="vrm-frame-dot red"></span>
                                            <span className="vrm-frame-dot yellow"></span>
                                            <span className="vrm-frame-dot green"></span>
                                        </div>
                                        <div className="text-muted small font-monospace" style={{ fontSize: '11px' }}>
                                            https://vrmaitechnology.com/careers?preview=true
                                        </div>
                                        <div style={{ width: '40px' }}></div>
                                    </div>
                                    <iframe
                                        key={previewKey}
                                        ref={previewIframeRef}
                                        src={`/careers?preview=true&k=${previewKey}`}
                                        title="Careers Preview"
                                        className="vrm-preview-iframe"
                                    />
                                </div>
                            </div>
                        </>
                    )}

                    {/* ============================================================== */}
                    {/* TAB: SETTINGS                                                  */}
                    {/* ============================================================== */}
                    {activeTab === 'settings' && (
                        <>
                            <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
                                <div>
                                    <h2 className="h4 fw-bold text-white mb-1">System & Careers Settings</h2>
                                    <p className="text-muted small mb-0">Configure recruiter notifications, dynamic job taxonomies, site flags, and security.</p>
                                </div>
                            </div>

                            {/* Settings Navigation Tabs */}
                            <div className="vrm-settings-tab-bar mb-4">
                                <button
                                    type="button"
                                    className={`vrm-settings-tab-btn ${settingsSubTab === 'profile' ? 'active' : ''}`}
                                    onClick={() => setSettingsSubTab('profile')}
                                >
                                    <i className="fas fa-user-circle me-2"></i>
                                    <span>My Profile</span>
                                </button>
                                {isSuperAdmin && (
                                    <>
                                        <button
                                            type="button"
                                            className={`vrm-settings-tab-btn ${settingsSubTab === 'careers' ? 'active' : ''}`}
                                            onClick={() => setSettingsSubTab('careers')}
                                        >
                                            <i className="fas fa-sliders-h me-2"></i>
                                            <span>Careers Settings</span>
                                        </button>
                                        <button
                                            type="button"
                                            className={`vrm-settings-tab-btn ${settingsSubTab === 'email' ? 'active' : ''}`}
                                            onClick={() => setSettingsSubTab('email')}
                                        >
                                            <i className="fas fa-envelope-open-text me-2"></i>
                                            <span>Email (SMTP)</span>
                                        </button>
                                        <button
                                            type="button"
                                            className={`vrm-settings-tab-btn ${settingsSubTab === 'data' ? 'active' : ''}`}
                                            onClick={() => setSettingsSubTab('data')}
                                        >
                                            <i className="fas fa-file-export me-2"></i>
                                            <span>Data Export</span>
                                        </button>
                                    </>
                                )}
                            </div>

                            {/* SUBTAB 1: My Profile */}
                            {settingsSubTab === 'profile' && (
                                <div className="row g-4">
                                    <div className="col-lg-6">
                                        <div className="vrm-dash-card">
                                            <div className="vrm-dash-card-header">
                                                <div className="vrm-dash-card-title-group">
                                                    <div className="vrm-dash-card-icon blue"><i className="fas fa-user-edit"></i></div>
                                                    <div>
                                                        <h3 className="vrm-dash-card-title">Profile Information</h3>
                                                        <p className="vrm-dash-card-sub">Update your display name and email address</p>
                                                    </div>
                                                </div>
                                            </div>

                                            {profileMsg.text && (
                                                <div className={`alert alert-${profileMsg.type} py-2 px-3 small rounded-3 mb-3`}>
                                                    {profileMsg.text}
                                                </div>
                                            )}

                                            <form onSubmit={handleSaveProfile}>
                                                <div className="mb-3">
                                                    <label className="vrm-admin-auth-label">Username</label>
                                                    <input
                                                        type="text"
                                                        className="vrm-admin-auth-input"
                                                        value={currentUser?.username || ''}
                                                        disabled
                                                        style={{ opacity: 0.6 }}
                                                    />
                                                    <small className="text-muted" style={{ fontSize: '11px' }}>Username cannot be changed.</small>
                                                </div>
                                                <div className="mb-3">
                                                    <label className="vrm-admin-auth-label">Display Name *</label>
                                                    <input
                                                        type="text"
                                                        className="vrm-admin-auth-input"
                                                        value={profileName}
                                                        onChange={(e) => setProfileName(e.target.value)}
                                                        required
                                                    />
                                                </div>
                                                <div className="mb-3">
                                                    <label className="vrm-admin-auth-label">Email Address *</label>
                                                    <input
                                                        type="email"
                                                        className="vrm-admin-auth-input"
                                                        value={profileEmail}
                                                        onChange={(e) => setProfileEmail(e.target.value)}
                                                        required
                                                    />
                                                </div>
                                                <div className="d-flex justify-content-end">
                                                    <button
                                                        type="submit"
                                                        className="vrm-btn-publish"
                                                        disabled={isSavingProfile}
                                                    >
                                                        {isSavingProfile ? 'Saving...' : 'Save Profile Changes'}
                                                    </button>
                                                </div>
                                            </form>
                                        </div>

                                        {/* Active Sessions & Global Signout */}
                                        <div className="vrm-dash-card mt-4">
                                            <div className="vrm-dash-card-header">
                                                <div className="vrm-dash-card-title-group">
                                                    <div className="vrm-dash-card-icon slate"><i className="fas fa-shield-alt"></i></div>
                                                    <div>
                                                        <h3 className="vrm-dash-card-title">Session Security</h3>
                                                        <p className="vrm-dash-card-sub">Manage active logins across browsers and devices</p>
                                                    </div>
                                                </div>
                                            </div>
                                            <p className="text-muted small">
                                                If you suspect unauthorized access or logged in on a public workstation, sign out of all active sessions immediately.
                                            </p>
                                            <button
                                                type="button"
                                                className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-2"
                                                onClick={() => setSignOutAllModal(true)}
                                            >
                                                <i className="fas fa-sign-out-alt"></i>
                                                <span>Sign Out of All Devices</span>
                                            </button>
                                        </div>
                                    </div>

                                    {/* Password Change Form */}
                                    <div className="col-lg-6">
                                        <div className="vrm-dash-card">
                                            <div className="vrm-dash-card-header">
                                                <div className="vrm-dash-card-title-group">
                                                    <div className="vrm-dash-card-icon green"><i className="fas fa-lock"></i></div>
                                                    <div>
                                                        <h3 className="vrm-dash-card-title">Change Password</h3>
                                                        <p className="vrm-dash-card-sub">Must contain at least 12 characters</p>
                                                    </div>
                                                </div>
                                            </div>

                                            {profilePassMsg.text && (
                                                <div className={`alert alert-${profilePassMsg.type} py-2 px-3 small rounded-3 mb-3`}>
                                                    {profilePassMsg.text}
                                                </div>
                                            )}

                                            <form onSubmit={handleChangeProfilePassword}>
                                                <div className="mb-3">
                                                    <label className="vrm-admin-auth-label">Current Password *</label>
                                                    <input
                                                        type="password"
                                                        className="vrm-admin-auth-input"
                                                        value={profileCurPass}
                                                        onChange={(e) => setProfileCurPass(e.target.value)}
                                                        required
                                                    />
                                                </div>
                                                <div className="mb-3">
                                                    <label className="vrm-admin-auth-label">New Password (min 12 chars) *</label>
                                                    <input
                                                        type="password"
                                                        className="vrm-admin-auth-input"
                                                        value={profileNewPass}
                                                        onChange={(e) => setProfileNewPass(e.target.value)}
                                                        minLength={12}
                                                        required
                                                    />
                                                </div>
                                                <div className="mb-4">
                                                    <label className="vrm-admin-auth-label">Confirm New Password *</label>
                                                    <input
                                                        type="password"
                                                        className="vrm-admin-auth-input"
                                                        value={profileConfPass}
                                                        onChange={(e) => setProfileConfPass(e.target.value)}
                                                        minLength={12}
                                                        required
                                                    />
                                                </div>
                                                <div className="d-flex justify-content-end">
                                                    <button
                                                        type="submit"
                                                        className="vrm-btn-publish"
                                                        disabled={isChangingProfilePass}
                                                    >
                                                        {isChangingProfilePass ? 'Updating...' : 'Update Password'}
                                                    </button>
                                                </div>
                                            </form>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* SUBTAB 2: Careers Settings (Superadmin only) */}
                            {settingsSubTab === 'careers' && isSuperAdmin && (
                                <div className="vrm-dash-card">
                                    <div className="vrm-dash-card-header">
                                        <div className="vrm-dash-card-title-group">
                                            <div className="vrm-dash-card-icon blue"><i className="fas fa-sliders-h"></i></div>
                                            <div>
                                                <h3 className="vrm-dash-card-title">Careers Portal Configuration</h3>
                                                <p className="vrm-dash-card-sub">Stored safely on server; instantly controls live website behavior</p>
                                            </div>
                                        </div>
                                    </div>

                                    {settingsMsg.text && (
                                        <div className={`alert alert-${settingsMsg.type} py-2 px-3 small rounded-3 mb-4`}>
                                            {settingsMsg.text}
                                        </div>
                                    )}

                                    {/* Section 1: Public Website Toggles */}
                                    <div className="p-3 rounded-3 mb-4" style={{ background: '#0b1220', border: '1px solid rgba(255,255,255,0.08)' }}>
                                        <h4 className="h6 fw-bold text-white mb-3">Portal Feature Toggles</h4>
                                        <div className="row g-4">
                                            <div className="col-md-6">
                                                <div className="form-check form-switch d-flex align-items-center justify-content-between p-0">
                                                    <div>
                                                        <label className="form-check-label text-white fw-semibold cursor-pointer" htmlFor="toggleAcceptApps">
                                                            Accept Applications
                                                        </label>
                                                        <div className="text-muted small">
                                                            When turned off, "Apply" buttons show a polite closed message and new submissions are paused.
                                                        </div>
                                                    </div>
                                                    <input
                                                        className="form-check-input ms-3"
                                                        type="checkbox"
                                                        id="toggleAcceptApps"
                                                        checked={settings.acceptApplications}
                                                        onChange={(e) => setSettings(prev => ({ ...prev, acceptApplications: e.target.checked }))}
                                                        style={{ width: '44px', height: '24px' }}
                                                    />
                                                </div>
                                            </div>

                                            <div className="col-md-6">
                                                <div className="form-check form-switch d-flex align-items-center justify-content-between p-0">
                                                    <div>
                                                        <label className="form-check-label text-white fw-semibold cursor-pointer" htmlFor="toggleGallery">
                                                            Show "Life at VRM" Section
                                                        </label>
                                                        <div className="text-muted small">
                                                            Controls whether the photo gallery culture section appears on the public /careers page.
                                                        </div>
                                                    </div>
                                                    <input
                                                        className="form-check-input ms-3"
                                                        type="checkbox"
                                                        id="toggleGallery"
                                                        checked={settings.showGallerySection}
                                                        onChange={(e) => setSettings(prev => ({ ...prev, showGallerySection: e.target.checked }))}
                                                        style={{ width: '44px', height: '24px' }}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Section 2: Notification Email Recipients */}
                                    <div className="mb-4">
                                        <label className="vrm-admin-auth-label">Recruitment Notification Email Recipients</label>
                                        <p className="text-muted small mb-2">When candidates submit an application, notifications are routed to these email addresses.</p>
                                        <div className="d-flex flex-wrap gap-2 mb-2">
                                            {(settings.notificationEmails || []).map((email, idx) => (
                                                <span key={idx} className="badge bg-dark border border-secondary text-light px-3 py-2 d-flex align-items-center gap-2">
                                                    <i className="fas fa-envelope text-primary"></i>
                                                    <span>{email}</span>
                                                    <button
                                                        type="button"
                                                        className="btn-close btn-close-white small p-0 ms-1"
                                                        onClick={() => handleRemoveNotificationEmail(idx)}
                                                        title="Remove recipient"
                                                    />
                                                </span>
                                            ))}
                                        </div>
                                        <div className="d-flex gap-2" style={{ maxWidth: '480px' }}>
                                            <input
                                                type="email"
                                                className="vrm-admin-auth-input"
                                                placeholder="e.g. hr@vrmaitechnology.com"
                                                value={newEmailInput}
                                                onChange={(e) => setNewEmailInput(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddNotificationEmail())}
                                            />
                                            <button
                                                type="button"
                                                className="btn btn-outline-primary btn-sm px-3"
                                                onClick={handleAddNotificationEmail}
                                            >
                                                Add
                                            </button>
                                        </div>
                                    </div>

                                    {/* Section 3: Dynamic Departments */}
                                    <div className="mb-4">
                                        <label className="vrm-admin-auth-label">Departments</label>
                                        <p className="text-muted small mb-2">Populates department dropdowns when creating job openings.</p>
                                        <div className="d-flex flex-wrap gap-2 mb-2">
                                            {(settings.departments || []).map((dept, idx) => (
                                                <span key={idx} className="badge bg-dark border border-secondary text-light px-3 py-2 d-flex align-items-center gap-2">
                                                    <span>{dept}</span>
                                                    <button
                                                        type="button"
                                                        className="btn-close btn-close-white small p-0 ms-1"
                                                        onClick={() => handleRemoveDepartment(idx)}
                                                    />
                                                </span>
                                            ))}
                                        </div>
                                        <div className="d-flex gap-2" style={{ maxWidth: '400px' }}>
                                            <input
                                                type="text"
                                                className="vrm-admin-auth-input"
                                                placeholder="Add department..."
                                                value={newDeptInput}
                                                onChange={(e) => setNewDeptInput(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddDepartment())}
                                            />
                                            <button type="button" className="btn btn-outline-primary btn-sm px-3" onClick={handleAddDepartment}>
                                                Add
                                            </button>
                                        </div>
                                    </div>

                                    {/* Section 4: Dynamic Locations */}
                                    <div className="mb-4">
                                        <label className="vrm-admin-auth-label">Locations</label>
                                        <div className="d-flex flex-wrap gap-2 mb-2">
                                            {(settings.locations || []).map((loc, idx) => (
                                                <span key={idx} className="badge bg-dark border border-secondary text-light px-3 py-2 d-flex align-items-center gap-2">
                                                    <span>{loc}</span>
                                                    <button
                                                        type="button"
                                                        className="btn-close btn-close-white small p-0 ms-1"
                                                        onClick={() => handleRemoveLocation(idx)}
                                                    />
                                                </span>
                                            ))}
                                        </div>
                                        <div className="d-flex gap-2" style={{ maxWidth: '400px' }}>
                                            <input
                                                type="text"
                                                className="vrm-admin-auth-input"
                                                placeholder="Add location..."
                                                value={newLocInput}
                                                onChange={(e) => setNewLocInput(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddLocation())}
                                            />
                                            <button type="button" className="btn btn-outline-primary btn-sm px-3" onClick={handleAddLocation}>
                                                Add
                                            </button>
                                        </div>
                                    </div>

                                    {/* Section 5: Dynamic Job Types */}
                                    <div className="mb-4">
                                        <label className="vrm-admin-auth-label">Job Types</label>
                                        <div className="d-flex flex-wrap gap-2 mb-2">
                                            {(settings.jobTypes || []).map((type, idx) => (
                                                <span key={idx} className="badge bg-dark border border-secondary text-light px-3 py-2 d-flex align-items-center gap-2">
                                                    <span>{type}</span>
                                                    <button
                                                        type="button"
                                                        className="btn-close btn-close-white small p-0 ms-1"
                                                        onClick={() => handleRemoveJobType(idx)}
                                                    />
                                                </span>
                                            ))}
                                        </div>
                                        <div className="d-flex gap-2" style={{ maxWidth: '400px' }}>
                                            <input
                                                type="text"
                                                className="vrm-admin-auth-input"
                                                placeholder="Add employment type..."
                                                value={newJobTypeInput}
                                                onChange={(e) => setNewJobTypeInput(e.target.value)}
                                                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddJobType())}
                                            />
                                            <button type="button" className="btn btn-outline-primary btn-sm px-3" onClick={handleAddJobType}>
                                                Add
                                            </button>
                                        </div>
                                    </div>

                                    {/* Save Button */}
                                    <div className="pt-3 border-top border-secondary d-flex justify-content-end">
                                        <button
                                            type="button"
                                            className="vrm-btn-publish"
                                            disabled={isSavingSettings}
                                            onClick={handleSaveCareersSettings}
                                        >
                                            {isSavingSettings ? 'Saving Settings...' : 'Save Careers Settings'}
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* SUBTAB 3: Email SMTP (Superadmin only) */}
                            {settingsSubTab === 'email' && isSuperAdmin && (
                                <div className="row g-4">
                                    <div className="col-lg-6">
                                        <div className="vrm-dash-card">
                                            <div className="vrm-dash-card-header">
                                                <div className="vrm-dash-card-title-group">
                                                    <div className="vrm-dash-card-icon green"><i className="fas fa-server"></i></div>
                                                    <div>
                                                        <h3 className="vrm-dash-card-title">SMTP Server Configuration</h3>
                                                        <p className="vrm-dash-card-sub">Active email transport configuration (passwords safely masked)</p>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="table-responsive">
                                                <table className="table table-dark table-sm mb-0">
                                                    <tbody>
                                                        <tr>
                                                            <td className="text-muted py-2">SMTP Host</td>
                                                            <td className="text-white font-monospace py-2">{smtpInfo?.host || 'smtp.gmail.com'}</td>
                                                        </tr>
                                                        <tr>
                                                            <td className="text-muted py-2">SMTP Port</td>
                                                            <td className="text-white font-monospace py-2">{smtpInfo?.port || '465'}</td>
                                                        </tr>
                                                        <tr>
                                                            <td className="text-muted py-2">Encryption</td>
                                                            <td className="text-white py-2">
                                                                <span className="badge bg-success">
                                                                    {smtpInfo?.secure ? 'SSL/TLS (Port 465)' : 'STARTTLS (Port 587)'}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                        <tr>
                                                            <td className="text-muted py-2">Sender Address</td>
                                                            <td className="text-white font-monospace py-2">{smtpInfo?.from || 'contactus@vrmaitechnology.com'}</td>
                                                        </tr>
                                                        <tr>
                                                            <td className="text-muted py-2">Auth User</td>
                                                            <td className="text-white font-monospace py-2">{smtpInfo?.auth?.user || 'contactus@vrmaitechnology.com'}</td>
                                                        </tr>
                                                        <tr>
                                                            <td className="text-muted py-2">Password</td>
                                                            <td className="text-muted font-monospace py-2">•••••••••••••• (stored in .env)</td>
                                                        </tr>
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Test Email Dispatcher */}
                                    <div className="col-lg-6">
                                        <div className="vrm-dash-card">
                                            <div className="vrm-dash-card-header">
                                                <div className="vrm-dash-card-title-group">
                                                    <div className="vrm-dash-card-icon blue"><i className="fas fa-paper-plane"></i></div>
                                                    <div>
                                                        <h3 className="vrm-dash-card-title">Send Test Email</h3>
                                                        <p className="vrm-dash-card-sub">Verify SMTP handshake and deliverability</p>
                                                    </div>
                                                </div>
                                            </div>

                                            {testEmailMsg.text && (
                                                <div className={`alert alert-${testEmailMsg.type} py-2 px-3 small rounded-3 mb-3`}>
                                                    {testEmailMsg.text}
                                                </div>
                                            )}

                                            <form onSubmit={handleSendTestEmail}>
                                                <div className="mb-3">
                                                    <label className="vrm-admin-auth-label">Recipient Email *</label>
                                                    <input
                                                        type="email"
                                                        className="vrm-admin-auth-input"
                                                        placeholder="e.g. your-email@domain.com"
                                                        value={testEmailTarget}
                                                        onChange={(e) => setTestEmailTarget(e.target.value)}
                                                        required
                                                    />
                                                </div>
                                                <p className="text-muted small">
                                                    Sends a test delivery verification from the server via NodeMailer. Rate-limited to 3 test emails per 10 minutes.
                                                </p>
                                                <div className="d-flex justify-content-end">
                                                    <button
                                                        type="submit"
                                                        className="vrm-btn-publish"
                                                        disabled={isSendingTestEmail}
                                                    >
                                                        {isSendingTestEmail ? 'Sending Test...' : 'Send Test Email'}
                                                    </button>
                                                </div>
                                            </form>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* SUBTAB 4: Data Export (Superadmin only) */}
                            {settingsSubTab === 'data' && isSuperAdmin && (
                                <div className="vrm-dash-card">
                                    <div className="vrm-dash-card-header">
                                        <div className="vrm-dash-card-title-group">
                                            <div className="vrm-dash-card-icon purple"><i className="fas fa-file-export"></i></div>
                                            <div>
                                                <h3 className="vrm-dash-card-title">Applicant Data Export</h3>
                                                <p className="vrm-dash-card-sub">Extract recruitment data for offline analysis or ATS integration</p>
                                            </div>
                                        </div>
                                    </div>

                                    {exportCsvMsg.text && (
                                        <div className={`alert alert-${exportCsvMsg.type} py-2 px-3 small rounded-3 mb-3`}>
                                            {exportCsvMsg.text}
                                        </div>
                                    )}

                                    <div className="p-4 rounded-3 text-center my-3" style={{ background: '#0b1220', border: '1px solid rgba(255,255,255,0.08)' }}>
                                        <div className="display-6 text-primary mb-3">
                                            <i className="fas fa-file-csv"></i>
                                        </div>
                                        <h4 className="h5 fw-bold text-white mb-2">Export Candidate Applications (.CSV)</h4>
                                        <p className="text-muted small mx-auto mb-4" style={{ maxWidth: '540px' }}>
                                            Generates a clean CSV file containing candidate names, email addresses, phone numbers, applied positions, years of experience, application statuses, and submission dates. Private resume binaries are excluded for security.
                                        </p>
                                        <button
                                            type="button"
                                            className="vrm-btn-publish d-inline-flex mx-auto align-items-center gap-2"
                                            onClick={handleExportCsv}
                                            disabled={isExportingCsv}
                                        >
                                            {isExportingCsv ? (
                                                <>
                                                    <span className="spinner-border spinner-border-sm" role="status"></span>
                                                    <span>Generating CSV...</span>
                                                </>
                                            ) : (
                                                <>
                                                    <i className="fas fa-download"></i>
                                                    <span>Download Applications CSV</span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {/* ============================================================== */}
                    {/* TAB: APPLICATIONS                                              */}
                    {/* ============================================================== */}
                    {activeTab === 'applications' && (
                        <>
                            <div className="d-flex justify-content-between align-items-center mb-4">
                                <div>
                                    <h2 className="h4 fw-bold text-white mb-1">Candidate Applications</h2>
                                    <p className="text-muted small mb-0">Review applicants, download resumes, and manage recruitment pipeline.</p>
                                </div>
                            </div>

                            {/* Metric Cards */}
                            <div className="vrm-admin-stats-grid mb-4">
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile blue"><i className="fas fa-users"></i></div>
                                        <div>
                                            <div className="vrm-stat-label">Total Received</div>
                                            <div className="vrm-stat-value">{appStats.total}</div>
                                        </div>
                                    </div>
                                </div>
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile purple"><i className="fas fa-bell"></i></div>
                                        <div>
                                            <div className="vrm-stat-label">New Applications</div>
                                            <div className="vrm-stat-value text-danger">{appStats.new}</div>
                                        </div>
                                    </div>
                                </div>
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile green"><i className="fas fa-star"></i></div>
                                        <div>
                                            <div className="vrm-stat-label">Shortlisted</div>
                                            <div className="vrm-stat-value green">{appStats.shortlisted}</div>
                                        </div>
                                    </div>
                                </div>
                                <div className="vrm-admin-stat-card">
                                    <div className="vrm-stat-left">
                                        <div className="vrm-stat-icon-tile slate"><i className="fas fa-user-check"></i></div>
                                        <div>
                                            <div className="vrm-stat-label">Reviewed</div>
                                            <div className="vrm-stat-value">{appStats.reviewed}</div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Controls Card */}
                            <div className="vrm-admin-controls-card mb-4">
                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
                                    <div className="vrm-gallery-pill-nav">
                                        <button className={`vrm-gallery-pill-btn ${appFilterStatus === 'all' ? 'active' : ''}`} onClick={() => setAppFilterStatus('all')}>
                                            All ({applications.length})
                                        </button>
                                        <button className={`vrm-gallery-pill-btn ${appFilterStatus === 'new' ? 'active' : ''}`} onClick={() => setAppFilterStatus('new')}>
                                            New ({appStats.new})
                                        </button>
                                        <button className={`vrm-gallery-pill-btn ${appFilterStatus === 'reviewed' ? 'active' : ''}`} onClick={() => setAppFilterStatus('reviewed')}>
                                            Reviewed ({appStats.reviewed})
                                        </button>
                                        <button className={`vrm-gallery-pill-btn ${appFilterStatus === 'shortlisted' ? 'active' : ''}`} onClick={() => setAppFilterStatus('shortlisted')}>
                                            Shortlisted ({appStats.shortlisted})
                                        </button>
                                        <button className={`vrm-gallery-pill-btn ${appFilterStatus === 'rejected' ? 'active' : ''}`} onClick={() => setAppFilterStatus('rejected')}>
                                            Rejected ({appStats.rejected})
                                        </button>
                                    </div>

                                    <div className="vrm-filter-search-box">
                                        <i className="fas fa-search vrm-filter-search-icon"></i>
                                        <input
                                            type="text"
                                            className="vrm-filter-search-input"
                                            placeholder="Search candidates..."
                                            value={globalSearch}
                                            onChange={(e) => setGlobalSearch(e.target.value)}
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Resume Download / Action Inline Toast */}
                            {resumeToast && (
                                <div className={`alert ${resumeToast.type === 'danger' ? 'alert-danger' : 'alert-success'} d-flex align-items-center justify-content-between py-2 px-3 mb-4 rounded-3 shadow-sm`} role="alert">
                                    <div className="d-flex align-items-center">
                                        <i className={`fas ${resumeToast.type === 'danger' ? 'fa-exclamation-circle' : 'fa-check-circle'} me-2`}></i>
                                        <span style={{ fontSize: '13.5px' }}>{resumeToast.message}</span>
                                    </div>
                                    <button type="button" className="btn-close btn-close-white ms-3" onClick={() => setResumeToast(null)} aria-label="Close"></button>
                                </div>
                            )}

                            {/* Applications Table */}
                            <div className="vrm-admin-table-card">
                                {isLoadingApps ? (
                                    <div className="text-center py-5">
                                        <div className="spinner-border text-primary spinner-border-sm me-2" role="status"></div>
                                        <span className="text-muted">Loading applications...</span>
                                    </div>
                                ) : filteredApplications.length === 0 ? (
                                    <div className="vrm-empty-state-box">
                                        <div className="vrm-empty-icon-wrap"><i className="fas fa-file-alt"></i></div>
                                        <div className="vrm-empty-title">No candidate applications found</div>
                                        <div className="vrm-empty-desc">New applications submitted via /careers will appear here.</div>
                                    </div>
                                ) : (
                                    <div className="table-responsive">
                                        <table className="vrm-dark-table">
                                            <thead>
                                                <tr>
                                                    <th>Applicant Name</th>
                                                    <th>Position</th>
                                                    <th>Contact</th>
                                                    <th>Experience</th>
                                                    <th>Resume</th>
                                                    <th>Status</th>
                                                    <th>Applied Date</th>
                                                    <th className="text-end pe-3" style={{ minWidth: '150px' }}>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {filteredApplications.map(app => (
                                                    <tr key={app.id}>
                                                        <td>
                                                            <div className="fw-bold text-white">{app.fullName}</div>
                                                            <small className="text-muted">{app.email}</small>
                                                        </td>
                                                        <td><span className="vrm-badge-cat">{app.position}</span></td>
                                                        <td className="small text-muted">{app.phone}</td>
                                                        <td className="small">{app.experience}</td>
                                                        <td>
                                                            {app.storedFileName ? (
                                                                <button
                                                                    type="button"
                                                                    className="vrm-btn-download-resume"
                                                                    onClick={() => handleDownloadResume(app)}
                                                                    disabled={downloadingAppId === app.id}
                                                                    title={`Download ${app.originalFileName || 'Resume'}`}
                                                                    aria-label={`Download resume for ${app.fullName}`}
                                                                >
                                                                    {downloadingAppId === app.id ? (
                                                                        <>
                                                                            <span className="spinner-border spinner-border-sm" role="status" style={{ width: '13px', height: '13px' }}></span>
                                                                            <span>Downloading...</span>
                                                                        </>
                                                                    ) : (
                                                                        <>
                                                                            <i className="fas fa-file-download"></i>
                                                                            <span>Download</span>
                                                                        </>
                                                                    )}
                                                                </button>
                                                            ) : (
                                                                <span className="text-muted small">None</span>
                                                            )}
                                                        </td>
                                                        <td>
                                                            <select
                                                                className="vrm-filter-select py-1 px-2"
                                                                value={app.status}
                                                                onChange={(e) => handleUpdateAppStatus(app.id, e.target.value)}
                                                                style={{ fontSize: '12px' }}
                                                            >
                                                                <option value="new">New</option>
                                                                <option value="reviewed">Reviewed</option>
                                                                <option value="shortlisted">Shortlisted</option>
                                                                <option value="rejected">Rejected</option>
                                                            </select>
                                                        </td>
                                                        <td className="small text-muted">
                                                            {app.appliedAt ? new Date(app.appliedAt).toLocaleDateString() : '—'}
                                                        </td>
                                                        <td className="text-end pe-3" style={{ minWidth: '150px' }}>
                                                            <div className="vrm-action-btns justify-content-end">
                                                                <button
                                                                    type="button"
                                                                    className="vrm-action-icon-btn view"
                                                                    onClick={() => setSelectedApp(app)}
                                                                    title="View Candidate Application"
                                                                    aria-label="View Candidate Application"
                                                                >
                                                                    <i className="far fa-eye"></i>
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    className="vrm-action-icon-btn delete"
                                                                    onClick={() => setAppToDelete(app)}
                                                                    title="Delete Application"
                                                                    aria-label="Delete Application"
                                                                >
                                                                    <i className="far fa-trash-alt"></i>
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </>
                    )}

                    {/* ============================================================== */}
                    {/* TAB: MANAGE ADMINS (Superadmin only)                           */}
                    {/* ============================================================== */}
                    {activeTab === 'admins' && isSuperAdmin && (
                        <>
                            <div className="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
                                <div>
                                    <h2 className="h4 fw-bold text-white mb-1">Admin Account Management</h2>
                                    <p className="text-muted small mb-0">Control team access, issue temporary credentials, and enforce role permissions.</p>
                                </div>
                                <button
                                    type="button"
                                    className="vrm-btn-primary-upload"
                                    onClick={handleOpenAddAdminModal}
                                >
                                    <i className="fas fa-user-plus"></i>
                                    <span>Add New Admin</span>
                                </button>
                            </div>

                            {/* Toolbar with Search */}
                            <div className="vrm-filter-toolbar-row mb-4">
                                <div className="vrm-filter-search-box">
                                    <i className="fas fa-search vrm-filter-search-icon"></i>
                                    <input
                                        type="text"
                                        className="vrm-filter-search-input"
                                        placeholder="Search admins by name, email or role..."
                                        value={globalSearch}
                                        onChange={(e) => setGlobalSearch(e.target.value)}
                                    />
                                </div>
                            </div>

                            {/* Admins Table */}
                            <div className="vrm-admin-table-card">
                                {isLoadingAdmins ? (
                                    <div className="text-center py-5">
                                        <div className="spinner-border text-primary spinner-border-sm me-2" role="status"></div>
                                        <span className="text-muted">Loading administrators...</span>
                                    </div>
                                ) : (
                                    <div className="table-responsive">
                                        <table className="vrm-dark-table">
                                            <thead>
                                                <tr>
                                                    <th>Admin User</th>
                                                    <th>Email</th>
                                                    <th>Role</th>
                                                    <th>Status</th>
                                                    <th>Last Updated</th>
                                                    <th className="text-end pe-3" style={{ minWidth: '150px' }}>Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {filteredAdmins.map(adm => {
                                                    const isSelf = String(adm.id) === String(currentUser?.id);
                                                    return (
                                                        <tr key={adm.id}>
                                                            <td>
                                                                <div className="fw-bold text-white">
                                                                    {adm.displayName || adm.username}
                                                                    {isSelf && <span className="badge bg-secondary ms-2 small">You</span>}
                                                                </div>
                                                                <small className="text-muted font-monospace">{adm.username}</small>
                                                            </td>
                                                            <td>{adm.email}</td>
                                                            <td>
                                                                <span className={`badge ${adm.role === 'superadmin' ? 'bg-danger' : 'bg-primary'} text-uppercase`}>
                                                                    {adm.role}
                                                                </span>
                                                            </td>
                                                            <td>
                                                                <span className={`vrm-status-badge ${adm.active ? 'published' : 'hidden'}`}>
                                                                    {adm.active ? 'Active' : 'Disabled'}
                                                                </span>
                                                                {adm.forcePasswordChange && (
                                                                    <span className="badge bg-warning text-dark ms-1 small">Temp Password</span>
                                                                )}
                                                            </td>
                                                            <td className="small text-muted">
                                                                {adm.updatedAt ? new Date(adm.updatedAt).toLocaleDateString() : '—'}
                                                            </td>
                                                            <td className="text-end pe-3" style={{ minWidth: '150px' }}>
                                                                <div className="vrm-action-btns justify-content-end">
                                                                    <button
                                                                        type="button"
                                                                        className="vrm-action-icon-btn edit"
                                                                        onClick={() => handleOpenEditAdminModal(adm)}
                                                                        title="Edit Admin Account"
                                                                        aria-label="Edit Admin Account"
                                                                    >
                                                                        <i className="far fa-edit"></i>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="vrm-action-icon-btn key"
                                                                        onClick={() => handleResetAdminPassword(adm.id, adm.username)}
                                                                        title="Reset Password"
                                                                        aria-label="Reset Password"
                                                                    >
                                                                        <i className="fas fa-key"></i>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        className="vrm-action-icon-btn delete"
                                                                        disabled={isSelf}
                                                                        onClick={() => !isSelf && setAdminToDelete(adm)}
                                                                        title={isSelf ? 'You cannot delete your own account' : 'Delete Admin Account'}
                                                                        aria-label={isSelf ? 'You cannot delete your own account' : 'Delete Admin Account'}
                                                                    >
                                                                        <i className="far fa-trash-alt"></i>
                                                                    </button>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </main>

            {/* ============================================================== */}
            {/* 3. MODALS (STYLED FOR DARK THEME)                              */}
            {/* ============================================================== */}

            {/* Change Password Modal */}
            <Modal show={showChangePassModal} onHide={() => setShowChangePassModal(false)} centered className="vrm-dark-modal">
                <form onSubmit={handleChangePasswordSubmit}>
                    <Modal.Header closeButton>
                        <Modal.Title><i className="fas fa-lock me-2 text-primary"></i> Change Admin Password</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        {changePassStatus.message && (
                            <div className={`alert ${changePassStatus.type === 'success' ? 'alert-success' : 'alert-danger'} py-2 px-3 small rounded-3 mb-3`}>
                                {changePassStatus.message}
                            </div>
                        )}
                        <div className="mb-3">
                            <label className="form-label">Current Password {!currentUser?.forcePasswordChange && <span className="text-danger">*</span>}</label>
                            <input
                                type="password"
                                className="form-control"
                                placeholder="Enter current password"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                required={!currentUser?.forcePasswordChange}
                            />
                        </div>
                        <div className="mb-3">
                            <label className="form-label">New Password (min 12 characters) <span className="text-danger">*</span></label>
                            <input
                                type="password"
                                className="form-control"
                                placeholder="Enter strong new password"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                required
                                minLength={12}
                            />
                        </div>
                        <div className="mb-2">
                            <label className="form-label">Confirm New Password <span className="text-danger">*</span></label>
                            <input
                                type="password"
                                className="form-control"
                                placeholder="Repeat new password"
                                value={confirmNewPassword}
                                onChange={(e) => setConfirmNewPassword(e.target.value)}
                                required
                                minLength={12}
                            />
                        </div>
                    </Modal.Body>
                    <Modal.Footer>
                        <button type="button" className="btn btn-outline-secondary" onClick={() => setShowChangePassModal(false)}>Cancel</button>
                        <button type="submit" disabled={isChangingPass} className="btn btn-primary px-4">
                            {isChangingPass ? 'Updating...' : 'Update Password'}
                        </button>
                    </Modal.Footer>
                </form>
            </Modal>

            {/* Temporary Password Modal */}
            <Modal show={tempPasswordModal.show} onHide={() => setTempPasswordModal(prev => ({ ...prev, show: false }))} centered className="vrm-dark-modal">
                <Modal.Header closeButton>
                    <Modal.Title><i className="fas fa-key text-warning me-2"></i> Temporary Password Generated</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <p className="text-muted small mb-3">{tempPasswordModal.message}</p>
                    <div className="p-3 bg-black bg-opacity-50 rounded-3 border border-secondary text-center my-3">
                        <div className="text-muted small mb-1">Temporary Password for <strong>{tempPasswordModal.username}</strong>:</div>
                        <div className="h4 fw-bold text-white mb-2 user-select-all font-monospace">{tempPasswordModal.password}</div>
                        <button type="button" onClick={copyTempPasswordToClipboard} className={`btn btn-sm ${copySuccess ? 'btn-success' : 'btn-outline-primary'}`}>
                            <i className={`fas ${copySuccess ? 'fa-check' : 'fa-copy'} me-1`}></i>
                            {copySuccess ? 'Copied to Clipboard!' : 'Copy Temporary Password'}
                        </button>
                    </div>
                </Modal.Body>
                <Modal.Footer>
                    <button type="button" className="btn btn-primary" onClick={() => setTempPasswordModal(prev => ({ ...prev, show: false }))}>
                        I Have Saved This Password
                    </button>
                </Modal.Footer>
            </Modal>

            {/* Upload / Edit Gallery Photo Modal */}
            <Modal show={showUploadModal} onHide={() => setShowUploadModal(false)} size="lg" centered scrollable className="vrm-dark-modal vrm-job-edit-modal">
                <form onSubmit={handleSavePhoto} className="d-flex flex-column" style={{ maxHeight: 'inherit', overflow: 'hidden' }}>
                    <Modal.Header closeButton>
                        <Modal.Title><i className="fas fa-camera text-primary me-2"></i> {editingPhoto ? 'Edit Photo Details' : 'Upload Team Photos'}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        {galleryFormError && (
                            <div className="alert alert-danger py-2 px-3 small rounded-3 mb-3">{galleryFormError}</div>
                        )}
                        {uploadBatchSummary && (
                            <div className={`alert alert-${uploadBatchSummary.type} py-2 px-3 small rounded-3 mb-3`}>
                                <strong>Upload Summary:</strong> {uploadBatchSummary.text}
                            </div>
                        )}
                        <div className="alert alert-info py-2 px-3 small rounded-3 mb-3">
                            <i className="fas fa-info-circle me-1"></i> <strong>Employee Privacy:</strong> Only upload photos of employees who agreed to be published.
                        </div>

                        {editingPhoto ? (
                            <>
                                <div className="mb-3 text-center p-3 bg-black bg-opacity-40 rounded-3 border border-secondary">
                                    {photoPreview && (
                                        <img src={photoPreview} alt="Preview" style={{ maxHeight: '200px', maxWidth: '100%', objectFit: 'contain', borderRadius: '6px' }} />
                                    )}
                                </div>
                                <div className="row g-3">
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Caption (Visible below photo)</label>
                                        <input
                                            type="text"
                                            className="form-control"
                                            placeholder="e.g. Festive smiles and team celebration"
                                            value={photoCaption}
                                            onChange={(e) => setPhotoCaption(e.target.value)}
                                        />
                                    </div>
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Category <span className="text-danger">*</span></label>
                                        <ComboBox
                                            value={photoCategory}
                                            onChange={setPhotoCategory}
                                            suggestions={categorySuggestions}
                                            placeholder="Select or type category..."
                                            required
                                            ariaLabel="Photo Category"
                                        />
                                    </div>
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Event</label>
                                        <ComboBox
                                            value={photoEvent}
                                            onChange={setPhotoEvent}
                                            suggestions={eventSuggestions}
                                            placeholder="Select or type event name..."
                                            ariaLabel="Photo Event"
                                        />
                                    </div>
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Event Date <span className="text-danger">*</span></label>
                                        <input type="date" className="form-control" value={photoEventDate} onChange={(e) => setPhotoEventDate(e.target.value)} required />
                                    </div>
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Alt Text (Required for SEO) <span className="text-danger">*</span></label>
                                        <input
                                            type="text"
                                            className="form-control"
                                            placeholder="e.g. VRM AI team celebrating Diwali festival"
                                            value={photoAltText}
                                            onChange={(e) => setPhotoAltText(e.target.value)}
                                            required
                                        />
                                    </div>
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Status</label>
                                        <select className="form-select" value={photoStatus} onChange={(e) => setPhotoStatus(e.target.value)}>
                                            <option value="hidden">Hidden / Pending Approval (Private)</option>
                                            <option value="published">Published (Live on Website)</option>
                                        </select>
                                    </div>
                                </div>
                            </>
                        ) : (
                            <>
                                {/* Multi-file Drag and Drop / File Picker */}
                                <div
                                    className={`vrm-dropzone-box mb-3 ${isDraggingModalFiles ? 'dragging' : ''}`}
                                    onDragOver={(e) => { e.preventDefault(); setIsDraggingModalFiles(true); }}
                                    onDragLeave={() => setIsDraggingModalFiles(false)}
                                    onDrop={(e) => {
                                        e.preventDefault();
                                        setIsDraggingModalFiles(false);
                                        if (e.dataTransfer.files) handleAddModalFiles(e.dataTransfer.files);
                                    }}
                                    onClick={() => modalFileInputRef.current?.click()}
                                >
                                    <i className="fas fa-cloud-upload-alt text-primary mb-2" style={{ fontSize: '32px' }}></i>
                                    <div className="fw-semibold text-white mb-1">Drag and drop multiple photos here, or click to browse</div>
                                    <div className="text-muted small">JPG, PNG, WebP • Max 5 MB per file • Up to 10 photos per batch</div>
                                    <input
                                        ref={modalFileInputRef}
                                        type="file"
                                        multiple
                                        accept="image/jpeg,image/png,image/webp"
                                        className="d-none"
                                        onChange={(e) => {
                                            handleAddModalFiles(e.target.files);
                                            e.target.value = '';
                                        }}
                                    />
                                </div>

                                {/* Shared Batch Settings */}
                                <div className="row g-3 mb-3">
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Category <span className="text-danger">*</span></label>
                                        <ComboBox
                                            value={photoCategory}
                                            onChange={setPhotoCategory}
                                            suggestions={categorySuggestions}
                                            placeholder="Select or type category..."
                                            required
                                            ariaLabel="Batch Photo Category"
                                        />
                                    </div>
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Event</label>
                                        <ComboBox
                                            value={photoEvent}
                                            onChange={setPhotoEvent}
                                            suggestions={eventSuggestions}
                                            placeholder="Select or type event name..."
                                            ariaLabel="Batch Photo Event"
                                        />
                                    </div>
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Event Date <span className="text-danger">*</span></label>
                                        <input type="date" className="form-control" value={photoEventDate} onChange={(e) => setPhotoEventDate(e.target.value)} required />
                                    </div>
                                    <div className="col-12 col-md-6">
                                        <label className="form-label">Status</label>
                                        <select className="form-select" value={photoStatus} onChange={(e) => setPhotoStatus(e.target.value)}>
                                            <option value="published">Published (Live on Website)</option>
                                            <option value="hidden">Hidden / Pending Approval</option>
                                        </select>
                                    </div>
                                </div>

                                {/* Apply to all photos (shown when 2+ files selected) */}
                                {uploadBatchFiles.length >= 2 && (
                                    <div className="vrm-apply-all-bar mb-3 p-3 rounded-3" style={{ background: '#0b1220', border: '1px solid rgba(255,255,255,0.1)' }}>
                                        <div className="row g-2 align-items-end">
                                            <div className="col-12 col-md-4">
                                                <label className="form-label small mb-1">Caption for all photos</label>
                                                <input
                                                    type="text"
                                                    className="form-control"
                                                    placeholder="Shared caption..."
                                                    value={modalBulkCaption}
                                                    onChange={(e) => setModalBulkCaption(e.target.value)}
                                                />
                                            </div>
                                            <div className="col-12 col-md-5">
                                                <label className="form-label small mb-1">Alt text for all photos</label>
                                                <input
                                                    type="text"
                                                    className="form-control"
                                                    placeholder="Shared alt text (auto-numbered)..."
                                                    value={modalBulkAltText}
                                                    onChange={(e) => setModalBulkAltText(e.target.value)}
                                                />
                                            </div>
                                            <div className="col-12 col-md-3 d-flex flex-column gap-2">
                                                <label className="d-flex align-items-center gap-2 text-light small mb-0" style={{ cursor: 'pointer' }}>
                                                    <input
                                                        type="checkbox"
                                                        className="vrm-checkbox-custom"
                                                        checked={modalBulkOverwrite}
                                                        onChange={(e) => setModalBulkOverwrite(e.target.checked)}
                                                    />
                                                    <span>Overwrite existing</span>
                                                </label>
                                                <button
                                                    type="button"
                                                    className="btn btn-outline-primary btn-sm vrm-apply-all-btn"
                                                    style={{ width: 'auto', alignSelf: 'flex-start' }}
                                                    onClick={handleApplyBulkModal}
                                                >
                                                    Apply to all
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                {/* Preview Grid of Selected Files */}
                                {uploadBatchFiles.length > 0 && (
                                    <div className="vrm-batch-preview-grid">
                                        {uploadBatchFiles.map((item) => (
                                            <div key={item.id} className={`vrm-batch-preview-card ${item.status}`}>
                                                <div className="vrm-batch-thumb-wrap">
                                                    {item.previewUrl ? (
                                                        <img src={item.previewUrl} alt={item.name} />
                                                    ) : (
                                                        <div className="vrm-batch-thumb-placeholder">
                                                            <i className="fas fa-file-exclamation text-danger"></i>
                                                        </div>
                                                    )}
                                                    <button
                                                        type="button"
                                                        className="vrm-batch-remove-btn"
                                                        onClick={() => handleRemoveModalFile(item.id)}
                                                        aria-label={`Remove ${item.name}`}
                                                        title="Remove file"
                                                    >
                                                        <i className="fas fa-times"></i>
                                                    </button>
                                                    <span className={`vrm-batch-status-pill ${item.status}`}>
                                                        {item.status === 'uploading' ? 'Uploading...' : item.status === 'uploaded' ? 'Uploaded' : item.status === 'failed' ? 'Failed' : 'Ready'}
                                                    </span>
                                                </div>
                                                <div className="vrm-batch-card-body">
                                                    <div className="text-truncate text-muted small mb-2" title={item.name}>
                                                        {item.name} ({(item.size / (1024 * 1024)).toFixed(2)} MB)
                                                    </div>
                                                    {item.error && (
                                                        <div className="text-danger small mb-2">{item.error}</div>
                                                    )}
                                                    <input
                                                        type="text"
                                                        className="form-control mb-2"
                                                        placeholder="Caption (optional)"
                                                        value={item.caption}
                                                        disabled={item.status === 'uploaded' || item.status === 'failed'}
                                                        onChange={(e) => handleUpdateModalFileField(item.id, 'caption', e.target.value)}
                                                    />
                                                    <input
                                                        type="text"
                                                        className="form-control"
                                                        placeholder="Alt text (required for SEO) *"
                                                        value={item.altText}
                                                        disabled={item.status === 'uploaded' || item.status === 'failed'}
                                                        onChange={(e) => handleUpdateModalFileField(item.id, 'altText', e.target.value)}
                                                        required={item.status !== 'failed'}
                                                    />
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </>
                        )}
                    </Modal.Body>
                    <Modal.Footer className="d-flex justify-content-end align-items-center gap-3">
                        <button type="button" className="btn btn-outline-secondary" onClick={() => setShowUploadModal(false)}>
                            {uploadBatchSummary ? 'Close' : 'Cancel'}
                        </button>
                        <button type="submit" disabled={isSavingPhoto || (!editingPhoto && uploadBatchFiles.length === 0)} className="btn btn-primary px-4" style={{ width: 'auto' }}>
                            {isSavingPhoto
                                ? 'Uploading...'
                                : (editingPhoto
                                    ? 'Save Changes'
                                    : `Upload ${uploadBatchFiles.filter(f => f.status !== 'failed').length || ''} Photo${uploadBatchFiles.filter(f => f.status !== 'failed').length === 1 ? '' : 's'}`)}
                        </button>
                    </Modal.Footer>
                </form>
            </Modal>

            {/* Delete Photo Modal */}
            <Modal show={!!photoToDelete} onHide={() => setPhotoToDelete(null)} centered className="vrm-dark-modal">
                <Modal.Header closeButton>
                    <Modal.Title className="text-danger"><i className="far fa-trash-alt me-2"></i> Delete Photo</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    Are you sure you want to delete this photo? This will permanently remove the original and thumbnail files from the server.
                </Modal.Body>
                <Modal.Footer>
                    <button className="btn btn-outline-secondary" onClick={() => setPhotoToDelete(null)}>Cancel</button>
                    <button className="btn btn-danger" disabled={isDeletingPhoto} onClick={handleDeletePhoto}>
                        {isDeletingPhoto ? 'Deleting...' : 'Delete Photo'}
                    </button>
                </Modal.Footer>
            </Modal>

            {/* Add / Edit Job Modal */}
            <Modal show={showEditJobModal} onHide={() => setShowEditJobModal(false)} size="lg" centered scrollable className="vrm-dark-modal vrm-job-edit-modal">
                <form onSubmit={handleSaveJob} className="d-flex flex-column" style={{ maxHeight: 'inherit', overflow: 'hidden' }}>
                    <Modal.Header closeButton>
                        <Modal.Title>{editingJobId ? 'Edit Job Opening' : 'Post New Job Opening'}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        {jobFormError && <div className="alert alert-danger py-2 px-3 small rounded-3 mb-3">{jobFormError}</div>}
                        <div className="row g-3">
                            <div className="col-md-8">
                                <label className="form-label">Job Title <span className="text-danger">*</span></label>
                                <input type="text" className="form-control" value={formTitle} onChange={(e) => handleTitleChange(e.target.value)} required />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Status</label>
                                <select className="form-select" value={formJobStatus} onChange={(e) => setFormJobStatus(e.target.value)}>
                                    <option value="draft">Draft</option>
                                    <option value="published">Published</option>
                                    <option value="closed">Closed</option>
                                </select>
                            </div>
                            <div className="col-12">
                                <label className="form-label">URL Slug <span className="text-danger">*</span></label>
                                <div className="input-group">
                                    <span className="input-group-text bg-dark border-secondary text-muted small">/careers/</span>
                                    <input type="text" className="form-control" value={formSlug} onChange={(e) => setFormSlug(e.target.value)} required />
                                </div>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Department <span className="text-danger">*</span></label>
                                <ComboBox
                                    value={formDepartment}
                                    onChange={setFormDepartment}
                                    suggestions={departmentSuggestions}
                                    placeholder="Select or type department..."
                                    required
                                    ariaLabel="Job Department"
                                />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Location <span className="text-danger">*</span></label>
                                <ComboBox
                                    value={formLocation}
                                    onChange={setFormLocation}
                                    suggestions={locationSuggestions}
                                    placeholder="Select or type location..."
                                    required
                                    ariaLabel="Job Location"
                                />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Employment Type</label>
                                <select
                                    className="form-select"
                                    value={formEmploymentType}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setFormEmploymentType(val);
                                        setFormEmploymentTypeSchema(mapJobTypeToSchema(val));
                                    }}
                                >
                                    <option value="Full-time">Full-time</option>
                                    <option value="Part-time">Part-time</option>
                                    <option value="Internship">Internship</option>
                                    <option value="Contract">Contract</option>
                                </select>
                            </div>
                            <div className="col-md-6">
                                <label className="form-label">Schema Employment Type (JSON-LD)</label>
                                <select
                                    className="form-select"
                                    value={formEmploymentTypeSchema}
                                    onChange={(e) => setFormEmploymentTypeSchema(e.target.value)}
                                >
                                    <option value="FULL_TIME">FULL_TIME</option>
                                    <option value="PART_TIME">PART_TIME</option>
                                    <option value="CONTRACTOR">CONTRACTOR</option>
                                    <option value="TEMPORARY">TEMPORARY</option>
                                    <option value="INTERN">INTERN</option>
                                </select>
                            </div>
                            <div className="col-md-6">
                                <label className="form-label">Experience</label>
                                <input
                                    type="text"
                                    className="form-control"
                                    placeholder="e.g. Fresher, 0-1, 1-3, 3-5, 5+"
                                    value={formExperience}
                                    onChange={(e) => setFormExperience(e.target.value)}
                                />
                            </div>
                            <div className="col-12">
                                <div className="p-3 rounded-3" style={{ background: 'rgba(15, 23, 42, 0.6)', border: '1px solid rgba(255,255,255,0.1)' }}>
                                    <div className="d-flex align-items-center gap-3">
                                        <button
                                            type="button"
                                            role="switch"
                                            id="modalShowSalarySwitch"
                                            aria-checked={formShowSalary}
                                            aria-label="Show Salary or Stipend"
                                            className={`vrm-toggle-switch ${formShowSalary ? 'on' : ''}`}
                                            onClick={() => setFormShowSalary(prev => !prev)}
                                        >
                                            <span className="vrm-toggle-thumb" />
                                        </button>
                                        <label
                                            htmlFor="modalShowSalarySwitch"
                                            className="text-white small fw-semibold mb-0"
                                            style={{ cursor: 'pointer' }}
                                            onClick={() => setFormShowSalary(prev => !prev)}
                                        >
                                            Show Salary / Stipend (emits JSON-LD baseSalary)
                                        </label>
                                    </div>
                                    {formShowSalary && (
                                        <div className="mt-3">
                                            <div className="row g-2">
                                                <div className="col-6 col-md-3">
                                                    <label className="form-label small mb-1">Salary Min</label>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        className="form-control"
                                                        placeholder="e.g. 15000"
                                                        value={formSalaryMin}
                                                        onChange={(e) => setFormSalaryMin(e.target.value)}
                                                    />
                                                </div>
                                                <div className="col-6 col-md-3">
                                                    <label className="form-label small mb-1">Salary Max</label>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        className="form-control"
                                                        placeholder="e.g. 25000"
                                                        value={formSalaryMax}
                                                        onChange={(e) => setFormSalaryMax(e.target.value)}
                                                    />
                                                </div>
                                                <div className="col-6 col-md-3">
                                                    <label className="form-label small mb-1">Currency</label>
                                                    <input
                                                        type="text"
                                                        className="form-control"
                                                        value={formSalaryCurrency}
                                                        onChange={(e) => setFormSalaryCurrency(e.target.value.toUpperCase())}
                                                    />
                                                </div>
                                                <div className="col-6 col-md-3">
                                                    <label className="form-label small mb-1">Unit</label>
                                                    <select
                                                        className="form-select"
                                                        value={formSalaryUnit}
                                                        onChange={(e) => setFormSalaryUnit(e.target.value)}
                                                    >
                                                        <option value="MONTH">MONTH</option>
                                                        <option value="YEAR">YEAR</option>
                                                    </select>
                                                </div>
                                            </div>
                                            <div className="text-muted mt-2" style={{ fontSize: '12px' }}>
                                                Only enter real salary/stipend. Leave off if not disclosed.
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                            <div className="col-12">
                                <label className="form-label">Short Description <span className="text-danger">*</span></label>
                                <textarea
                                    ref={shortDescRef}
                                    className="form-control vrm-autogrow-textarea vrm-autogrow-short"
                                    value={formShortDesc}
                                    onChange={(e) => {
                                        setFormShortDesc(e.target.value);
                                        autoGrowTextarea(e.target);
                                    }}
                                    required
                                />
                            </div>
                            <div className="col-12">
                                <label className="form-label">Key Responsibilities (one per line)</label>
                                <textarea
                                    ref={responsibilitiesRef}
                                    className="form-control font-monospace vrm-autogrow-textarea vrm-autogrow-list"
                                    value={formResponsibilities}
                                    onChange={(e) => {
                                        setFormResponsibilities(e.target.value);
                                        autoGrowTextarea(e.target);
                                    }}
                                />
                            </div>
                            <div className="col-12">
                                <label className="form-label">Requirements (one per line)</label>
                                <textarea
                                    ref={requirementsRef}
                                    className="form-control font-monospace vrm-autogrow-textarea vrm-autogrow-list"
                                    value={formRequirements}
                                    onChange={(e) => {
                                        setFormRequirements(e.target.value);
                                        autoGrowTextarea(e.target);
                                    }}
                                />
                            </div>
                            <div className="col-md-6">
                                <label className="form-label">Apply Email</label>
                                <input type="email" className="form-control" value={formApplyEmail} readOnly disabled style={{ opacity: 0.7 }} />
                            </div>
                            <div className="col-md-6">
                                <label className="form-label">External Apply Link (Optional)</label>
                                <input type="url" className="form-control" placeholder="https://..." value={formApplyLink} onChange={(e) => setFormApplyLink(e.target.value)} />
                            </div>
                        </div>
                    </Modal.Body>
                    <Modal.Footer>
                        <button type="button" className="btn btn-outline-secondary" onClick={() => setShowEditJobModal(false)}>Cancel</button>
                        <button type="submit" disabled={isSavingJob} className="btn btn-primary px-4">
                            {isSavingJob ? 'Saving...' : (editingJobId ? 'Save Changes' : 'Create Job')}
                        </button>
                    </Modal.Footer>
                </form>
            </Modal>

            {/* Delete Job Modal */}
            <Modal show={!!jobToDelete} onHide={() => setJobToDelete(null)} centered className="vrm-dark-modal">
                <Modal.Header closeButton>
                    <Modal.Title className="text-danger"><i className="far fa-trash-alt me-2"></i> Delete Job Opening</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    Are you sure you want to delete <strong>{jobToDelete?.title}</strong>? This action cannot be undone.
                </Modal.Body>
                <Modal.Footer>
                    <button className="btn btn-outline-secondary" onClick={() => setJobToDelete(null)}>Cancel</button>
                    <button className="btn btn-danger" disabled={isDeletingJob} onClick={handleDeleteJob}>
                        {isDeletingJob ? 'Deleting...' : 'Delete Job'}
                    </button>
                </Modal.Footer>
            </Modal>

            {/* Application Detail Modal */}
            <Modal show={!!selectedApp} onHide={() => setSelectedApp(null)} size="lg" centered className="vrm-dark-modal">
                <Modal.Header closeButton>
                    <Modal.Title><i className="fas fa-file-alt me-2 text-primary"></i> Application: {selectedApp?.fullName}</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    {selectedApp && (
                        <div className="row g-3">
                            <div className="col-12 col-md-6">
                                <label className="form-label text-muted small mb-1">Position Applied</label>
                                <div className="p-2 px-3 rounded-3 bg-black bg-opacity-30 border border-secondary border-opacity-50">
                                    <span className="vrm-badge-cat">{selectedApp.position}</span>
                                </div>
                            </div>
                            <div className="col-12 col-md-6">
                                <label className="form-label text-muted small mb-1">Candidate Experience</label>
                                <div className="p-2 px-3 rounded-3 bg-black bg-opacity-30 border border-secondary border-opacity-50 fw-semibold text-white">
                                    {selectedApp.experience || 'Not specified'}
                                </div>
                            </div>
                            <div className="col-12 col-md-6">
                                <label className="form-label text-muted small mb-1">Email Address</label>
                                <div className="p-2 px-3 rounded-3 bg-black bg-opacity-30 border border-secondary border-opacity-50">
                                    <a href={`mailto:${selectedApp.email}`} className="text-info text-decoration-none fw-semibold">
                                        <i className="far fa-envelope me-2"></i>{selectedApp.email}
                                    </a>
                                </div>
                            </div>
                            <div className="col-12 col-md-6">
                                <label className="form-label text-muted small mb-1">Contact Phone</label>
                                <div className="p-2 px-3 rounded-3 bg-black bg-opacity-30 border border-secondary border-opacity-50 text-white fw-semibold">
                                    <i className="fas fa-phone-alt me-2 text-muted"></i>{selectedApp.phone || 'Not provided'}
                                </div>
                            </div>

                            {/* Cover Letter Box */}
                            <div className="col-12">
                                <label className="form-label text-muted small mb-1">Cover Letter</label>
                                <div className="vrm-cover-letter-box">
                                    {selectedApp.coverLetter || 'No cover letter submitted.'}
                                </div>
                            </div>

                            {/* Attached Resume: Dedicated Full-Width Row */}
                            <div className="col-12">
                                <label className="form-label text-muted small mb-1">Attached Resume</label>
                                {selectedApp.storedFileName ? (
                                    <div className="vrm-resume-download-card">
                                        <div className="vrm-resume-file-icon">
                                            <i className={
                                                (selectedApp.originalFileName || selectedApp.storedFileName || '').toLowerCase().endsWith('.pdf')
                                                    ? 'fas fa-file-pdf text-danger'
                                                    : 'fas fa-file-word text-primary'
                                            }></i>
                                        </div>
                                        <div className="vrm-resume-info">
                                            <div className="vrm-resume-title-row">
                                                <span className="fw-semibold text-white">Download Resume</span>
                                                <span className="badge bg-secondary bg-opacity-50 text-light ms-2" style={{ fontSize: '10.5px' }}>
                                                    {((selectedApp.originalFileName || selectedApp.storedFileName || '').split('.').pop() || 'FILE').toUpperCase()}
                                                </span>
                                            </div>
                                            <div
                                                className="vrm-resume-filename"
                                                title={selectedApp.originalFileName || selectedApp.storedFileName}
                                            >
                                                {selectedApp.originalFileName || selectedApp.storedFileName}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className="vrm-btn-download-action"
                                            onClick={() => handleDownloadResume(selectedApp)}
                                            disabled={downloadingAppId === selectedApp.id}
                                            title={`Download ${selectedApp.originalFileName || 'Resume'}`}
                                            aria-label={`Download resume for ${selectedApp.fullName}`}
                                        >
                                            {downloadingAppId === selectedApp.id ? (
                                                <>
                                                    <span className="spinner-border spinner-border-sm" role="status" style={{ width: '13px', height: '13px' }}></span>
                                                    <span>Downloading...</span>
                                                </>
                                            ) : (
                                                <>
                                                    <i className="fas fa-file-download"></i>
                                                    <span>Download</span>
                                                </>
                                            )}
                                        </button>
                                    </div>
                                ) : (
                                    <div className="p-3 bg-black bg-opacity-40 rounded-3 border border-secondary text-muted small">
                                        <i className="fas fa-info-circle me-1"></i> No resume file attached to this application.
                                    </div>
                                )}
                            </div>

                            {/* Application Status: Dedicated Full-Width Row */}
                            <div className="col-12">
                                <label className="form-label text-muted small mb-1">Application Pipeline Status</label>
                                <div className="d-flex align-items-center gap-3 flex-wrap">
                                    <select
                                        className="form-select"
                                        value={selectedApp.status}
                                        onChange={(e) => handleUpdateAppStatus(selectedApp.id, e.target.value)}
                                        style={{ maxWidth: '280px' }}
                                    >
                                        <option value="new">New (Awaiting Review)</option>
                                        <option value="reviewed">Reviewed</option>
                                        <option value="shortlisted">Shortlisted</option>
                                        <option value="rejected">Rejected</option>
                                    </select>
                                    <span className="small text-muted">Status updates automatically in the pipeline.</span>
                                </div>
                            </div>
                        </div>
                    )}
                </Modal.Body>
                <Modal.Footer className="d-flex justify-content-between align-items-center flex-wrap gap-3">
                    <div className="text-muted small d-flex align-items-center">
                        <i className="far fa-calendar-alt text-primary me-2"></i>
                        <span>Applied on: {selectedApp?.appliedAt ? new Date(selectedApp.appliedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—'}</span>
                    </div>
                    <div className="d-flex align-items-center gap-2">
                        {selectedApp?.email && (
                            <a
                                href={`mailto:${selectedApp.email}?subject=${encodeURIComponent(`VRM AI Technology - Application for ${selectedApp.position || 'Open Role'}`)}`}
                                className="vrm-btn-reply-email"
                                title={`Send email to ${selectedApp.email}`}
                                aria-label={`Reply by email to ${selectedApp.fullName}`}
                            >
                                <i className="far fa-envelope"></i>
                                <span>Reply by email</span>
                            </a>
                        )}
                        <button
                            type="button"
                            className="btn btn-outline-secondary vrm-modal-close-btn"
                            onClick={() => setSelectedApp(null)}
                        >
                            Close
                        </button>
                    </div>
                </Modal.Footer>
            </Modal>

            {/* Delete Application Modal */}
            <Modal show={!!appToDelete} onHide={() => setAppToDelete(null)} centered className="vrm-dark-modal">
                <Modal.Header closeButton>
                    <Modal.Title className="text-danger"><i className="far fa-trash-alt me-2"></i> Delete Application</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <p className="text-white fw-semibold mb-2">Delete this application permanently? This cannot be undone.</p>
                    <p className="text-muted small mb-0">Candidate: <strong>{appToDelete?.fullName}</strong> ({appToDelete?.position || 'Applicant'}). The attached resume file will also be removed permanently from disk.</p>
                </Modal.Body>
                <Modal.Footer>
                    <button className="btn btn-outline-secondary" onClick={() => setAppToDelete(null)}>Cancel</button>
                    <button className="btn btn-danger px-3" disabled={isDeletingApp} onClick={handleDeleteApp}>
                        {isDeletingApp ? 'Deleting...' : 'Delete Permanently'}
                    </button>
                </Modal.Footer>
            </Modal>

            {/* Add / Edit Admin Modal */}
            <Modal show={showAddAdminModal} onHide={() => setShowAddAdminModal(false)} centered className="vrm-dark-modal">
                <form onSubmit={handleSaveAdminUser}>
                    <Modal.Header closeButton>
                        <Modal.Title>{editingAdmin ? `Edit Admin: ${editingAdmin.username}` : 'Add New Admin Account'}</Modal.Title>
                    </Modal.Header>
                    <Modal.Body>
                        {adminFormError && <div className="alert alert-danger py-2 px-3 small rounded-3 mb-3">{adminFormError}</div>}
                        {!editingAdmin && (
                            <div className="mb-3">
                                <label className="form-label">Username <span className="text-danger">*</span></label>
                                <input type="text" className="form-control" value={adminFormUsername} onChange={(e) => setAdminFormUsername(e.target.value)} required />
                            </div>
                        )}
                        <div className="mb-3">
                            <label className="form-label">Display Name <span className="text-danger">*</span></label>
                            <input type="text" className="form-control" value={adminFormDisplayName} onChange={(e) => setAdminFormDisplayName(e.target.value)} required />
                        </div>
                        <div className="mb-3">
                            <label className="form-label">Email Address <span className="text-danger">*</span></label>
                            <input type="email" className="form-control" value={adminFormEmail} onChange={(e) => setAdminFormEmail(e.target.value)} required />
                        </div>
                        <div className="mb-3">
                            <label className="form-label">Role <span className="text-danger">*</span></label>
                            <select className="form-select" value={adminFormRole} onChange={(e) => setAdminFormRole(e.target.value)}>
                                <option value="admin">Admin (Manage Jobs, Applications & Gallery)</option>
                                <option value="superadmin">Superadmin (Full Control + Manage Admins)</option>
                            </select>
                        </div>
                        {editingAdmin && (
                            <div className="mb-2">
                                <div className="form-check form-switch">
                                    <input className="form-check-input" type="checkbox" id="activeSwitch" checked={adminFormActive} onChange={(e) => setAdminFormActive(e.target.checked)} />
                                    <label className="form-check-label text-white small" htmlFor="activeSwitch">Account Active</label>
                                </div>
                            </div>
                        )}
                    </Modal.Body>
                    <Modal.Footer>
                        <button type="button" className="btn btn-outline-secondary" onClick={() => setShowAddAdminModal(false)}>Cancel</button>
                        <button type="submit" disabled={isSavingAdmin} className="btn btn-primary px-4">
                            {isSavingAdmin ? 'Saving...' : (editingAdmin ? 'Save Changes' : 'Create Admin')}
                        </button>
                    </Modal.Footer>
                </form>
            </Modal>

            {/* Delete Admin Modal */}
            <Modal show={!!adminToDelete} onHide={() => setAdminToDelete(null)} centered className="vrm-dark-modal">
                <Modal.Header closeButton>
                    <Modal.Title className="text-danger"><i className="far fa-trash-alt me-2"></i> Delete Admin</Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    Are you sure you want to delete admin account <strong>{adminToDelete?.username}</strong>?
                </Modal.Body>
                <Modal.Footer>
                    <button className="btn btn-outline-secondary" onClick={() => setAdminToDelete(null)}>Cancel</button>
                    <button className="btn btn-danger" disabled={isDeletingAdmin} onClick={handleDeleteAdmin}>
                        {isDeletingAdmin ? 'Deleting...' : 'Delete Admin'}
                    </button>
                </Modal.Footer>
            </Modal>

            {/* Hidden Input for Replacing Media Image */}
            <input
                ref={replaceFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
                onChange={handleReplaceMediaImage}
            />

            {/* Media Detail & Edit Modal */}
            <Modal
                show={!!mediaDetailPhoto}
                onHide={handleCloseMediaDetail}
                size="lg"
                centered
                className="vrm-dark-modal"
            >
                {mediaDetailPhoto && (
                    <form onSubmit={handleSaveMediaDetail}>
                        <Modal.Header closeButton>
                            <Modal.Title className="d-flex align-items-center gap-2">
                                <i className="fas fa-image text-primary"></i>
                                <span>Media Asset Details</span>
                            </Modal.Title>
                        </Modal.Header>
                        <Modal.Body>
                            {mediaDetailError && (
                                <div className="alert alert-danger py-2 px-3 small rounded-3 mb-3">
                                    {mediaDetailError}
                                </div>
                            )}

                            <div className="row g-4">
                                {/* Left: Large Preview & Quick Image Actions */}
                                <div className="col-md-5">
                                    <div className="rounded-3 overflow-hidden border border-secondary mb-3 text-center" style={{ background: '#0b1220' }}>
                                        <img
                                            src={mediaDetailPhoto.imagePath}
                                            alt={mediaDetailPhoto.altText || 'Preview'}
                                            className="img-fluid w-100"
                                            style={{ maxHeight: '280px', objectFit: 'cover' }}
                                        />
                                    </div>

                                    {/* Technical Specs */}
                                    <div className="p-3 rounded-3 mb-3 small" style={{ background: '#0b1220', border: '1px solid rgba(255,255,255,0.08)' }}>
                                        <div className="d-flex justify-content-between text-muted py-1 border-bottom border-secondary">
                                            <span>File Size:</span>
                                            <span className="text-white font-monospace">{formatBytes(mediaDetailPhoto.fileSize)}</span>
                                        </div>
                                        <div className="d-flex justify-content-between text-muted py-1 border-bottom border-secondary">
                                            <span>Dimensions:</span>
                                            <span className="text-white font-monospace">
                                                {mediaDetailPhoto.width && mediaDetailPhoto.height
                                                    ? `${mediaDetailPhoto.width} × ${mediaDetailPhoto.height} px`
                                                    : 'Responsive HD'}
                                            </span>
                                        </div>
                                        <div className="d-flex justify-content-between text-muted py-1">
                                            <span>Uploaded:</span>
                                            <span className="text-white">
                                                {mediaDetailPhoto.createdAt ? new Date(mediaDetailPhoto.createdAt).toLocaleDateString() : '—'}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Action Buttons */}
                                    <div className="d-flex flex-column gap-2">
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-primary d-flex align-items-center justify-content-center gap-2"
                                            onClick={() => replaceFileInputRef.current?.click()}
                                            disabled={isReplacingMediaImage}
                                        >
                                            <i className="fas fa-sync-alt"></i>
                                            <span>{isReplacingMediaImage ? 'Replacing...' : 'Replace Image File'}</span>
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-secondary d-flex align-items-center justify-content-center gap-2"
                                            onClick={() => handleCopyMediaUrl(mediaDetailPhoto)}
                                        >
                                            <i className={`fas ${mediaCopyFeedback ? 'fa-check text-success' : 'fa-link'}`}></i>
                                            <span>{mediaCopyFeedback ? 'Public URL Copied!' : 'Copy Public URL'}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Right: Editable Metadata */}
                                <div className="col-md-7">
                                    <div className="mb-3">
                                        <label className="vrm-admin-auth-label">Caption / Title</label>
                                        <input
                                            type="text"
                                            className="vrm-admin-auth-input"
                                            placeholder="e.g. Annual Tech Symposium 2026"
                                            value={mediaDetailForm.caption}
                                            onChange={(e) => setMediaDetailForm(prev => ({ ...prev, caption: e.target.value }))}
                                        />
                                    </div>

                                    <div className="row g-2 mb-3">
                                        <div className="col-sm-4">
                                            <label className="vrm-admin-auth-label">Category</label>
                                            <ComboBox
                                                value={mediaDetailForm.category}
                                                onChange={(val) => setMediaDetailForm(prev => ({ ...prev, category: val }))}
                                                suggestions={categorySuggestions}
                                                placeholder="Select or type category..."
                                                inputClassName="vrm-admin-auth-input"
                                                ariaLabel="Media Detail Category"
                                            />
                                        </div>
                                        <div className="col-sm-4">
                                            <label className="vrm-admin-auth-label">Event</label>
                                            <ComboBox
                                                value={mediaDetailForm.event || ''}
                                                onChange={(val) => setMediaDetailForm(prev => ({ ...prev, event: val }))}
                                                suggestions={eventSuggestions}
                                                placeholder="Select or type event..."
                                                inputClassName="vrm-admin-auth-input"
                                                ariaLabel="Media Detail Event"
                                            />
                                        </div>
                                        <div className="col-sm-4">
                                            <label className="vrm-admin-auth-label">Event Date</label>
                                            <input
                                                type="date"
                                                className="vrm-admin-auth-input"
                                                value={mediaDetailForm.eventDate}
                                                onChange={(e) => setMediaDetailForm(prev => ({ ...prev, eventDate: e.target.value }))}
                                            />
                                        </div>
                                    </div>

                                    <div className="mb-3">
                                        <label className="vrm-admin-auth-label">
                                            Alt Text <span className="text-danger">* (Required for Published)</span>
                                        </label>
                                        <textarea
                                            className="vrm-admin-auth-input"
                                            rows="3"
                                            placeholder="Descriptive text for visually impaired visitors and SEO..."
                                            value={mediaDetailForm.altText}
                                            onChange={(e) => setMediaDetailForm(prev => ({ ...prev, altText: e.target.value }))}
                                            required={mediaDetailForm.status === 'published'}
                                        />
                                        <small className="text-muted" style={{ fontSize: '11px' }}>
                                            Mandatory: photos cannot be published without accessible alt text.
                                        </small>
                                    </div>

                                    <div className="mb-3">
                                        <label className="vrm-admin-auth-label">Publishing Status</label>
                                        <select
                                            className="vrm-admin-auth-input"
                                            value={mediaDetailForm.status}
                                            onChange={(e) => setMediaDetailForm(prev => ({ ...prev, status: e.target.value }))}
                                        >
                                            <option value="published">Published (Visible on Live /careers)</option>
                                            <option value="hidden">Hidden (Draft / Archive)</option>
                                        </select>
                                    </div>
                                </div>
                            </div>
                        </Modal.Body>
                        <Modal.Footer>
                            <button
                                type="button"
                                className="btn btn-outline-danger me-auto"
                                onClick={() => {
                                    handleCloseMediaDetail();
                                    setPhotoToDelete(mediaDetailPhoto);
                                }}
                            >
                                <i className="far fa-trash-alt me-1"></i> Delete
                            </button>
                            <button type="button" className="btn btn-outline-secondary" onClick={handleCloseMediaDetail}>
                                Close
                            </button>
                            <button type="submit" className="vrm-btn-publish" disabled={isSavingMediaDetail}>
                                {isSavingMediaDetail ? 'Saving...' : 'Save Changes'}
                            </button>
                        </Modal.Footer>
                    </form>
                )}
            </Modal>

            {/* Bulk Action Confirmation Modal */}
            <Modal
                show={bulkActionModal.show}
                onHide={() => setBulkActionModal({ show: false, action: '', count: 0 })}
                centered
                className="vrm-dark-modal"
            >
                <Modal.Header closeButton>
                    <Modal.Title className={bulkActionModal.action === 'delete' ? 'text-danger' : 'text-white'}>
                        <i className={`fas ${bulkActionModal.action === 'delete' ? 'fa-trash-alt' : bulkActionModal.action === 'publish' ? 'fa-check' : 'fa-eye-slash'} me-2`}></i>
                        Confirm Bulk {bulkActionModal.action.toUpperCase()}
                    </Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    Are you sure you want to <strong>{bulkActionModal.action}</strong> {bulkActionModal.count} selected photo(s)?
                    {bulkActionModal.action === 'delete' && (
                        <div className="alert alert-danger py-2 px-3 small rounded-3 mt-3 mb-0">
                            <i className="fas fa-exclamation-triangle me-1"></i> This action permanently deletes these files from storage.
                        </div>
                    )}
                </Modal.Body>
                <Modal.Footer>
                    <button
                        type="button"
                        className="btn btn-outline-secondary"
                        onClick={() => setBulkActionModal({ show: false, action: '', count: 0 })}
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        className={`btn ${bulkActionModal.action === 'delete' ? 'btn-danger' : bulkActionModal.action === 'publish' ? 'btn-success' : 'btn-warning'}`}
                        disabled={isExecutingBulk}
                        onClick={handleExecuteBulkAction}
                    >
                        {isExecutingBulk ? 'Processing...' : `Yes, ${bulkActionModal.action} (${bulkActionModal.count})`}
                    </button>
                </Modal.Footer>
            </Modal>

            {/* Sign Out of All Devices Modal */}
            <Modal
                show={signOutAllModal}
                onHide={() => setSignOutAllModal(false)}
                centered
                className="vrm-dark-modal"
            >
                <Modal.Header closeButton>
                    <Modal.Title className="text-warning">
                        <i className="fas fa-shield-alt me-2"></i> Sign Out of All Devices
                    </Modal.Title>
                </Modal.Header>
                <Modal.Body>
                    <p className="mb-2">
                        This action will immediately rotate your authentication token version on the server.
                    </p>
                    <div className="alert alert-warning py-2 px-3 small rounded-3 mb-0">
                        All currently active sessions on your mobile devices, tablets, and desktop browsers will be terminated, including this one. You will be redirected to sign in again.
                    </div>
                </Modal.Body>
                <Modal.Footer>
                    <button type="button" className="btn btn-outline-secondary" onClick={() => setSignOutAllModal(false)}>
                        Cancel
                    </button>
                    <button
                        type="button"
                        className="btn btn-warning"
                        disabled={isSigningOutAll}
                        onClick={handleSignOutAllDevices}
                    >
                        {isSigningOutAll ? 'Signing out...' : 'Sign Out Everywhere'}
                    </button>
                </Modal.Footer>
            </Modal>
        </div>
    );
}

export default AdminCareers;
