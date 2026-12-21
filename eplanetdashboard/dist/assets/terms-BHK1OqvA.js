var e=`<!DOCTYPE html>
<html lang="en" class="scroll-smooth">
<head>
    <base href="/" />
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Terms & Conditions — DreamSky Education Consultancy</title>
    
    <!-- Meta Description & SEO -->
    <meta name="description" content="Terms and Conditions for student applications and consultancy services at DreamSky Education Consultancy, Nepal." />
    
    <!-- Google Fonts -->
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400&family=Inter:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.0/css/all.min.css" />
    
    <!-- Tailwind CSS (CDN) -->
    <script src="https://cdn.tailwindcss.com"><\/script>
    <script>
        tailwind.config = {
            theme: {
                extend: {
                    fontFamily: { 
                        'sans': ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'],
                        'jakarta': ['"Plus Jakarta Sans"', 'sans-serif'],
                        'inter': ['Inter', 'sans-serif']
                    },
                    colors: {
                        navy: '#0A0A0A',
                        redAccent: '#DC2626',
                        redAccentDark: '#B91C1C',
                        grayBg: '#F8FAFC',
                        cardBg: '#FFFFFF',
                        darkCard: '#141414',
                    },
                    borderRadius: { 'xl': '20px', '2xl': '24px', '3xl': '32px' },
                    boxShadow: {
                        'soft': '0 10px 40px rgba(0,0,0,0.04)',
                        'glow': '0 12px 40px rgba(220,38,38,0.18)',
                        'glass': '0 8px 32px rgba(0,0,0,0.04)',
                        'premium': '0 20px 60px rgba(0,0,0,0.08)',
                    }
                }
            }
        }
    <\/script>
    
    <style>
        body {
            font-family: 'Plus Jakarta Sans', sans-serif;
            color: #374151;
            -webkit-font-smoothing: antialiased;
        }
        h1, h2, h3, h4, h5, h6 {
            font-family: 'Plus Jakarta Sans', sans-serif;
            color: #0A0A0A;
        }

        /* --- Header & Glass Navigation --- */
        .glass-nav {
            background: rgba(10, 10, 10, 0.85);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border-bottom: 1px solid rgba(255, 255, 255, 0.12);
            transition: all 0.4s cubic-bezier(0.23, 1, 0.32, 1);
        }
        .glass-nav .nav-logo-text {
            color: #FFFFFF;
            transition: color 0.4s ease;
        }
        .glass-nav .nav-link {
            position: relative;
            font-weight: 500;
            color: rgba(255, 255, 255, 0.90);
            transition: color 0.3s ease;
        }
        .glass-nav .nav-link::after {
            content: '';
            position: absolute;
            bottom: -4px;
            left: 0;
            width: 0;
            height: 2px;
            background: #DC2626;
            border-radius: 4px;
            transition: width 0.3s cubic-bezier(0.25, 0.46, 0.45, 0.94);
        }
        .glass-nav .nav-link:hover {
            color: #F87171;
        }
        .glass-nav .nav-link:hover::after {
            width: 100%;
        }
        .glass-nav .nav-login-btn {
            background: #F3F4F6;
            border: 1px solid #E5E7EB;
            color: #1F2937;
            transition: all 0.3s ease;
        }
        .glass-nav .nav-login-btn:hover {
            background: #FEF2F2;
            border-color: #FECDD3;
            color: #DC2626;
            transform: translateY(-1px);
        }
        .glass-nav .nav-cta-btn {
            background: #DC2626;
            color: #FFFFFF;
            box-shadow: 0 4px 20px rgba(220, 38, 38, 0.35);
            transition: all 0.3s ease;
        }
        .glass-nav .nav-cta-btn:hover {
            background: #B91C1C;
            transform: translateY(-1px);
        }

        /* Scrolled state */
        .glass-nav.scrolled {
            background: rgba(255, 255, 255, 0.95) !important;
            backdrop-filter: blur(20px) !important;
            -webkit-backdrop-filter: blur(20px) !important;
            border-bottom: 1px solid rgba(229, 231, 235, 0.8) !important;
            box-shadow: 0 4px 25px rgba(0, 0, 0, 0.06) !important;
        }
        .glass-nav.scrolled .nav-logo-text { color: #0A0A0A !important; }
        .glass-nav.scrolled .hamburger-icon { color: #0A0A0A !important; }
        .glass-nav.scrolled .nav-link { color: #1F2937 !important; }
        .glass-nav.scrolled .nav-link:hover { color: #DC2626 !important; }
        .glass-nav.scrolled .nav-login-btn {
            background: #F3F4F6;
            border-color: #E5E7EB;
            color: #1F2937;
        }
        .glass-nav.scrolled .nav-login-btn:hover {
            background: #FEF2F2;
            border-color: #FECDD3;
            color: #DC2626;
        }

        /* --- Mobile Navigation Drawer --- */
        .mobile-menu {
            position: fixed;
            top: 0;
            right: -100%;
            width: 100%;
            max-width: 380px;
            height: 100vh;
            background: #FFFFFF;
            padding: 90px 28px 40px;
            transition: right 0.4s cubic-bezier(0.23, 1, 0.32, 1);
            box-shadow: -10px 0 60px rgba(0, 0, 0, 0.10);
            overflow-y: auto;
            z-index: 1000;
        }
        .mobile-menu.open { right: 0; }
        .mobile-overlay {
            position: fixed;
            inset: 0;
            background: rgba(0, 0, 0, 0.50);
            backdrop-filter: blur(4px);
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.4s ease;
            z-index: 999;
        }
        .mobile-overlay.active {
            opacity: 1;
            pointer-events: all;
        }

        /* Custom Scrollbars */
        ::-webkit-scrollbar { width: 7px; }
        ::-webkit-scrollbar-track { background: #F1F5F9; }
        ::-webkit-scrollbar-thumb { background: #DC2626; border-radius: 10px; }

        .slim-footer {
            background: linear-gradient(135deg, #050B18 0%, #0A162C 50%, #060B16 100%);
            color: #FFFFFF;
            border-top: 1px solid rgba(220, 38, 38, 0.20);
            position: relative;
        }

        /* Legal Content Styling */
        .legal-clause {
            scroll-margin-top: 100px;
        }
    </style>
</head>
<body class="antialiased text-slate-800 bg-[#FAFBFD] selection:bg-rose-500 selection:text-white text-base">

    <!-- MOBILE OVERLAY & DRAWER MENU -->
    <div class="mobile-overlay" id="mobileOverlay"></div>
    <div class="mobile-menu" id="mobileMenu">
        <a  href="/#home" class="block py-3.5 text-[#0A0A0A] font-semibold border-b border-gray-100 hover:text-redAccent transition">Home</a>
        <div class="border-b border-gray-100 py-3">
            <div class="text-[#0A0A0A] font-bold text-sm mb-2 text-redAccent">About Us</div>
            <div class="pl-4 space-y-2 text-xs font-semibold">
                <a  href="/mission-vision" class="block py-1 text-gray-600 hover:text-redAccent">Mission and Vision</a>
                <a  href="/team" class="block py-1 text-gray-600 hover:text-redAccent">Our Team</a>
            </div>
        </div>
        <div class="border-b border-gray-100 py-3">
            <div class="text-[#0A0A0A] font-bold text-sm mb-2 text-redAccent">Destinations</div>
            <div class="pl-4 space-y-2 text-xs font-semibold">
                <a  href="/australia" class="block py-1 text-gray-600 hover:text-redAccent">🇦🇺 Study in Australia</a>
                <a  href="/canada" class="block py-1 text-gray-600 hover:text-redAccent">🇨🇦 Study in Canada</a>
                <a  href="/uk" class="block py-1 text-gray-600 hover:text-redAccent">🇬🇧 Study in UK</a>
                <a  href="/usa" class="block py-1 text-gray-600 hover:text-redAccent">🇺🇸 Study in USA</a>
                <a  href="/newzealand" class="block py-1 text-gray-600 hover:text-redAccent">🇳🇿 Study in New Zealand</a>
                <a  href="/europe" class="block py-1 text-gray-600 hover:text-redAccent">🇪🇺 Study in Europe</a>
            </div>
        </div>
        <a  href="/#partners" class="block py-3.5 text-[#0A0A0A] font-semibold border-b border-gray-100 hover:text-redAccent transition">Universities</a>
        <a  href="/#journey" class="block py-3.5 text-[#0A0A0A] font-semibold border-b border-gray-100 hover:text-redAccent transition">Study Journey</a>
        <button onclick="openAuthModal('login'); document.getElementById('mobileMenu')?.classList.remove('open'); document.getElementById('mobileOverlay')?.classList.remove('active');" class="mt-4 w-full flex items-center justify-center gap-2 bg-rose-50 text-gray-900 border border-rose-200 font-bold py-3 rounded-full hover:bg-redAccent hover:text-white transition shadow-sm">
            <i class="fas fa-user-circle text-base text-redAccent"></i> Login
        </button>
        <a  href="/#contact" class="mt-3 block w-full text-center bg-redAccent text-white font-semibold py-3.5 rounded-full hover:bg-redAccentDark transition shadow-md">Book Free Consultation</a>
    </div>

    <!-- ============================================================
    HEADER — Glass Navigation with Interactive Hover Dropdowns
    ============================================================ -->
    <header class="fixed top-0 left-0 w-full z-50 glass-nav" id="header">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="flex items-center justify-between h-20">
                <a  href="/" class="flex items-center gap-3 group">
                    <img src="./Dream Sky Logo.jpeg" alt="DreamSky" class="w-10 h-10 rounded-xl object-contain bg-white p-1 shadow-md border border-gray-100 group-hover:scale-105 transition-transform duration-300" />
                    <div class="nav-logo-text font-bold text-xl leading-tight tracking-tight">Dream<span class="text-blue-600">Sky</span></div>
                </a>

                <nav class="hidden xl:flex items-center gap-8">
                    <a  href="/#home" class="nav-link text-sm py-1">Home</a>
                    
                    <!-- About Us Dropdown Menu -->
                    <div class="relative group py-2">
                        <a  href="/#about" class="nav-link text-sm py-1 inline-flex items-center gap-1.5 cursor-pointer">
                            <span>About Us</span>
                            <i class="fas fa-chevron-down text-[10px] opacity-80 group-hover:rotate-180 transition-transform duration-300"></i>
                        </a>

                        <!-- Dropdown Popup Card -->
                        <div class="absolute top-full left-0 w-56 bg-white/95 backdrop-blur-xl rounded-2xl p-2 shadow-2xl border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform translate-y-2 group-hover:translate-y-0 z-50">
                            <a  href="/mission-vision" class="flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <i class="fas fa-bullseye text-redAccent w-4 text-center group-hover/item:scale-110 transition-transform"></i>
                                <span>Mission and Vision</span>
                            </a>
                            <a  href="/team" class="flex items-center gap-3 px-4 py-3 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <i class="fas fa-users text-redAccent w-4 text-center group-hover/item:scale-110 transition-transform"></i>
                                <span>Our Team</span>
                            </a>
                        </div>
                    </div>

                    <!-- Destinations Dropdown Menu -->
                    <div class="relative group py-2">
                        <a  href="/#destinations" class="nav-link text-sm py-1 inline-flex items-center gap-1.5 cursor-pointer">
                            <span>Destinations</span>
                            <i class="fas fa-chevron-down text-[10px] opacity-80 group-hover:rotate-180 transition-transform duration-300"></i>
                        </a>

                        <!-- Dropdown Popup Card -->
                        <div class="absolute top-full left-0 w-60 bg-white/95 backdrop-blur-xl rounded-2xl p-2 shadow-2xl border border-gray-100 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-300 transform translate-y-2 group-hover:translate-y-0 z-50">
                            <a  href="/australia" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇦🇺</span>
                                <span>Study in Australia</span>
                            </a>
                            <a  href="/canada" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇨🇦</span>
                                <span>Study in Canada</span>
                            </a>
                            <a  href="/uk" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇬🇧</span>
                                <span>Study in UK</span>
                            </a>
                            <a  href="/usa" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇺🇸</span>
                                <span>Study in USA</span>
                            </a>
                            <a  href="/newzealand" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇳🇿</span>
                                <span>Study in New Zealand</span>
                            </a>
                            <a  href="/europe" class="flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-bold text-gray-700 hover:text-redAccent hover:bg-rose-50/80 hover:translate-x-1 transition-all duration-200 group/item">
                                <span class="text-base group-hover/item:scale-125 transition-transform">🇪🇺</span>
                                <span>Study in Europe</span>
                            </a>
                        </div>
                    </div>

                    <a  href="/#partners" class="nav-link text-sm py-1">Universities</a>
                    <a  href="/#journey" class="nav-link text-sm py-1">Journey</a>
                    <a  href="/#contact" class="nav-link text-sm py-1">Contact</a>
                </nav>

                <div class="flex items-center gap-2.5">
                    <button onclick="openAuthModal('login')" class="nav-login-btn hidden sm:inline-flex items-center gap-2 text-xs font-semibold px-5 py-2.5 rounded-full transition transform hover:-translate-y-0.5 shadow-md hover:shadow-lg cursor-pointer">
                        <i class="fas fa-user-circle text-sm"></i> Login
                    </button>
                    <a  href="/#contact" class="nav-cta-btn hidden sm:inline-flex text-xs font-semibold px-5 py-2.5 rounded-full transition transform hover:-translate-y-0.5 shadow-md hover:shadow-lg">
                        Book Consultation <i class="fas fa-arrow-right ml-2 my-auto group-hover:translate-x-1 transition-transform"></i>
                    </a>
                    <button class="xl:hidden p-2 text-white hover:text-redAccent hover:scale-110 transition focus:outline-none hamburger-icon" id="hamburger" aria-label="Toggle Navigation">
                        <i class="fas fa-bars text-2xl"></i>
                    </button>
                </div>
            </div>
        </div>
    </header>

    <!-- HERO HEADER BANNER -->
    <section class="pt-32 pb-16 bg-gradient-to-b from-[#0A0A0A] via-[#111827] to-[#0A0A0A] text-white relative overflow-hidden">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
            <div class="max-w-3xl">
<div class="mb-6 inline-flex items-center gap-3.5 bg-white/10 backdrop-blur-md px-5 py-3 rounded-2xl border border-white/20 shadow-lg">
                    <img src="./Dream Sky Logo.jpeg" alt="DreamSky Logo" class="w-12 h-12 rounded-xl object-contain bg-white p-1 shadow-md border border-white/20" />
                    <div>
                        <div class="text-white font-black text-xl leading-tight tracking-tight">Dream<span class="text-blue-500">Sky</span> Education Consultancy</div>
                        <div class="text-xs text-rose-300 font-semibold tracking-wide">Official Legal Agreement & Document</div>
                    </div>
                </div>
                <span class="text-rose-400 font-extrabold text-xs tracking-[0.25em] uppercase block mb-3">
                    LEGAL & COMPLIANCE AGREEMENT
                </span>
                <h1 class="text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight mb-4">
                    Terms & Conditions for Student Application
                </h1>
                <p class="text-gray-300 text-sm sm:text-base leading-relaxed font-normal">
                    Please read these terms carefully before submitting your application. By submitting an application or engaging DreamSky Education Consultancy services, you acknowledge and agree to abide by the following clauses.
                </p>
                <div class="mt-6 flex flex-wrap items-center gap-6 text-xs text-gray-400 border-t border-gray-800 pt-5">
                    <div><strong>Last Updated:</strong> February 2026</div>
                    <div><strong>Governing Law:</strong> Federal Democratic Republic of Nepal</div>
                    <div><strong>Applies to:</strong> All Registered Applicants & Students</div>
                </div>
            </div>
        </div>
    </section>

    <!-- MAIN CONTENT SECTION -->
    <section class="py-16 bg-[#FAFBFD]">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="grid grid-cols-1 lg:grid-cols-12 gap-12">
                
                <!-- STICKY TABLE OF CONTENTS SIDEBAR -->
                <aside class="lg:col-span-4">
                    <div class="sticky top-28 bg-white rounded-3xl p-6 shadow-sm border border-gray-200/80 space-y-4">
                        <h3 class="text-sm font-black text-[#0A0A0A] uppercase tracking-wider border-b border-gray-100 pb-3">
                            Document Navigation
                        </h3>
                        <nav class="space-y-1 text-xs font-semibold text-gray-600 max-h-[70vh] overflow-y-auto pr-2">
                            <a href="#section-1" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">1. Accuracy of Information</a>
                            <a href="#section-2" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">2. Consent to Process Personal Data</a>
                            <a href="#section-3" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">3. No Guarantee of Admission or Visa</a>
                            <a href="#section-4" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">4. Responsibility for Documents</a>
                            <a href="#section-5" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">5. Consultancy Services</a>
                            <a href="#section-6" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">6. Fees and Payments</a>
                            <a href="#section-7" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">7. Changes by Third Parties</a>
                            <a href="#section-8" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">8. Communication Consent</a>
                            <a href="#section-9" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">9. Electronic Documents & Signatures</a>
                            <a href="#section-10" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">10. Privacy & Confidentiality</a>
                            <a href="#section-11" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">11. Student Responsibilities</a>
                            <a href="#section-12" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">12. Limitation of Liability</a>
                            <a href="#section-13" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">13. Withdrawal of Application</a>
                            <a href="#section-14" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">14. Governing Law</a>
                            <a href="#section-15" class="block py-1.5 px-3 rounded-lg hover:bg-rose-50 hover:text-redAccent transition">15. Declaration</a>
                        </nav>
                        
                        <div class="pt-4 border-t border-gray-100 text-xs text-gray-500">
                            Have legal questions regarding your application contract? Contact our compliance officer at <a href="mailto:info@dreamsky.edu.np" class="text-redAccent font-bold hover:underline" target="_blank" rel="noopener noreferrer">info@dreamsky.edu.np</a>.
                        </div>
                    </div>
                </aside>

                <!-- LEGAL CLAUSES CONTENT -->
                <main class="lg:col-span-8 space-y-10">

                    

                    <!-- Clause 1 -->
                    <article id="section-1" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 1.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">1. Accuracy of Information</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            I declare that all information and documents submitted by me are true, accurate, complete, and genuine. I understand that providing false, misleading, or fraudulent information may result in rejection of my application, cancellation of admission, visa refusal, or legal action.
                        </p>
                    </article>

                    <!-- Clause 2 -->
                    <article id="section-2" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 2.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">2. Consent to Process Personal Data</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            I authorize the consultancy to collect, store, process, verify, and share my personal information and supporting documents with educational institutions, scholarship providers, government authorities, visa offices, testing agencies, financial institutions, accommodation providers, and other relevant organizations solely for the purpose of my study abroad application.
                        </p>
                    </article>

                    <!-- Clause 3 -->
                    <article id="section-3" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 3.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">3. No Guarantee of Admission or Visa</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            I understand that submission of this application does not guarantee admission, scholarship, visa approval, employment, permanent residency, or any other immigration benefit. Final decisions are made solely by the respective institutions and government authorities.
                        </p>
                    </article>

                    <!-- Clause 4 -->
                    <article id="section-4" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 4.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">4. Responsibility for Documents</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            I am responsible for providing complete and authentic documents within the required deadlines. Any delay, rejection, or additional cost resulting from incomplete or incorrect documents shall be my responsibility.
                        </p>
                    </article>

                    <!-- Clause 5 -->
                    <article id="section-5" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 5.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">5. Consultancy Services</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            The consultancy agrees to provide professional guidance and application assistance based on the information provided by me. However, the consultancy cannot influence or guarantee decisions made by universities, embassies, immigration authorities, or other third parties.
                        </p>
                    </article>

                    <!-- Editorial Image 2 -->
                    

                    <!-- Clause 6 -->
                    <article id="section-6" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 6.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">6. Fees and Payments</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            I agree to pay all applicable consultancy service fees, university application fees, examination fees, visa fees, courier charges, translation charges, and other applicable expenses as communicated to me. Unless otherwise agreed in writing, fees paid to the consultancy are non-refundable after services have commenced.
                        </p>
                    </article>

                    <!-- Clause 7 -->
                    <article id="section-7" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 7.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">7. Changes by Third Parties</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            I understand that universities, colleges, governments, embassies, immigration authorities, and other organizations may change admission requirements, tuition fees, visa rules, scholarships, deadlines, or policies at any time without prior notice.
                        </p>
                    </article>

                    <!-- Clause 8 -->
                    <article id="section-8" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 8.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">8. Communication Consent</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            I authorize the consultancy to communicate with me through phone calls, SMS, email, WhatsApp, Viber, or other electronic communication channels regarding my application, services, and important updates.
                        </p>
                    </article>

                    <!-- Clause 9 -->
                    <article id="section-9" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 9.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">9. Electronic Documents and Signatures</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            I agree that electronic submissions, scanned documents, digital signatures, and online acceptance of these terms shall have the same legal effect as original signed documents, where permitted by applicable law.
                        </p>
                    </article>

                    <!-- Clause 10 -->
                    <article id="section-10" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 10.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">10. Privacy</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            The consultancy will maintain reasonable confidentiality of my personal information and use it only for legitimate educational and related purposes. Information may be disclosed where required by law or necessary to process my application.
                        </p>
                    </article>

                    <!-- Clause 11 -->
                    <article id="section-11" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-4">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 11.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">11. Student Responsibilities</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            I agree to adhere to the following operational guidelines throughout the duration of my engagement with DreamSky Education Consultancy:
                        </p>
                        <ul class="list-disc pl-6 space-y-2 text-sm sm:text-base text-gray-600 font-medium">
                            <li>Provide complete and accurate information.</li>
                            <li>Respond promptly to requests for additional documents.</li>
                            <li>Inform the consultancy of any changes to my contact details or academic status.</li>
                            <li>Comply with the laws and regulations of my destination country and educational institution.</li>
                        </ul>
                    </article>

                    <!-- Clause 12 -->
                    <article id="section-12" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 12.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">12. Limitation of Liability</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            The consultancy shall not be liable for losses arising from admission refusal, visa refusal, scholarship refusal, delays by third parties, policy changes, travel restrictions, pandemics, natural disasters, force majeure events, or any circumstances beyond its reasonable control.
                        </p>
                    </article>

                    <!-- Clause 13 -->
                    <article id="section-13" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 13.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">13. Withdrawal of Application</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            If I decide to withdraw my application, I shall notify the consultancy in writing. Any applicable refunds shall be governed by the consultancy's refund policy and the policies of the relevant institutions.
                        </p>
                    </article>

                    <!-- Clause 14 -->
                    <article id="section-14" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-3">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 14.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">14. Governing Law</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            These Terms and Conditions shall be governed by the laws of Nepal. Any disputes shall be subject to the jurisdiction of the competent courts of Nepal unless otherwise agreed.
                        </p>
                    </article>

                    <!-- Clause 15 -->
                    <article id="section-15" class="legal-clause bg-white rounded-3xl p-8 shadow-sm border border-gray-200/80 space-y-4">
                        <span class="text-xs font-black text-redAccent uppercase tracking-widest">Section 15.0</span>
                        <h2 class="text-xl sm:text-2xl font-black text-[#0A0A0A]">15. Declaration</h2>
                        <p class="text-sm sm:text-base text-gray-600 leading-relaxed">
                            By clicking "Submit Application" or signing this application, I confirm that:
                        </p>
                        <ul class="list-disc pl-6 space-y-2 text-sm sm:text-base text-gray-600 font-medium">
                            <li>I have read and understood these Terms and Conditions.</li>
                            <li>I voluntarily consent to the processing of my information.</li>
                            <li>I understand the risks associated with international admissions and visa applications.</li>
                            <li>I agree to abide by these Terms and Conditions.</li>
                        </ul>
                    </article>

                </main>

            </div>
        </div>
    </section>

    <!-- FOOTER -->
    <footer class="slim-footer py-14">
        <!-- Top Royal Blue & Red Brand Line -->
        <div class="h-1 w-full bg-gradient-to-r from-blue-600 via-redAccent to-blue-500 absolute top-0 left-0 right-0"></div>

        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 pb-12 border-b border-white/10">
                
                <!-- Col 1: Brand, Bio & Accreditations (4 cols) -->
                <div class="lg:col-span-4 space-y-4">
                    <div class="flex items-center gap-3">
                        <img src="./Dream Sky Logo.jpeg" alt="DreamSky" class="w-11 h-11 rounded-xl object-contain bg-white p-1 shadow-md border border-white/20" />
                        <div class="text-white font-black text-xl leading-tight tracking-tight">Dream<span class="text-blue-600">Sky</span></div>
                    </div>
                    <p class="text-xs text-gray-300 leading-relaxed font-normal">
                        Nepal's premier education consultancy empowering students with admissions, visa guidance, test prep (IELTS/PTE), and post-arrival support for top global universities.
                    </p>
                    
                    <!-- Govt Approval Badges -->
                    <div class="flex flex-wrap items-center gap-2 pt-1">
                        <span class="bg-blue-900/60 text-blue-200 border border-blue-700/50 text-[10px] font-semibold px-2.5 py-1 rounded-md">
                            <i class="fas fa-check-circle text-blue-400 mr-1"></i> MOEST Approved
                        </span>
                        <span class="bg-red-900/40 text-red-200 border border-red-700/40 text-[10px] font-semibold px-2.5 py-1 rounded-md">
                            <i class="fas fa-shield-alt text-red-400 mr-1"></i> TITI Certified
                        </span>
                    </div>

                    <!-- Social Icons (Facebook, Instagram & TikTok Only) -->
                    <div class="flex gap-2.5 pt-2">
                        <a  href="/" class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:bg-redAccent hover:text-white transition-all duration-300 text-xs shadow-sm" title="Facebook"><i class="fab fa-facebook-f"></i></a>
                        <a  href="/" class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:bg-redAccent hover:text-white transition-all duration-300 text-xs shadow-sm" title="Instagram"><i class="fab fa-instagram"></i></a>
                        <a  href="/" class="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-gray-300 hover:bg-redAccent hover:text-white transition-all duration-300 text-xs shadow-sm" title="TikTok"><i class="fab fa-tiktok"></i></a>
                    </div>
                </div>

                <!-- Col 2: Navigation Links (2 cols) -->
                <div class="lg:col-span-2 space-y-3">
                    <h4 class="text-xs font-bold text-white uppercase tracking-wider border-b border-blue-500/30 pb-2 inline-block">Quick Links</h4>
                    <ul class="space-y-2 text-xs text-gray-300 font-medium">
                        <li><a  href="/#home" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Home</a></li>
                        <li><a  href="/#about" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> About Us & Team</a></li>
                        <li><a  href="/#destinations" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Destinations</a></li>
                        <li><a  href="/#partners" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Universities</a></li>
                        <li><a  href="/#journey" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Study Journey</a></li>
                        <li><a  href="/#contact" class="hover:text-blue-400 transition flex items-center gap-1.5"><i class="fas fa-chevron-right text-[8px] text-blue-500"></i> Contact Us</a></li>
                    </ul>
                </div>

                <!-- Col 3: Study Destinations (3 cols) -->
                <div class="lg:col-span-3 space-y-3">
                    <h4 class="text-xs font-bold text-white uppercase tracking-wider border-b border-blue-500/30 pb-2 inline-block">Top Countries</h4>
                    <ul class="space-y-2 text-xs text-gray-300 font-medium">
                        <li><a  href="/australia" class="hover:text-blue-400 transition flex items-center gap-2.5"><span class="px-1.5 py-0.5 rounded bg-blue-900/80 text-blue-300 font-extrabold text-[10px] uppercase border border-blue-600/40 tracking-wider shrink-0">AU</span> <span>Study in Australia</span></a></li>
                        <li><a  href="/canada" class="hover:text-blue-400 transition flex items-center gap-2.5"><span class="px-1.5 py-0.5 rounded bg-blue-900/80 text-blue-300 font-extrabold text-[10px] uppercase border border-blue-600/40 tracking-wider shrink-0">CA</span> <span>Study in Canada</span></a></li>
                        <li><a  href="/uk" class="hover:text-blue-400 transition flex items-center gap-2.5"><span class="px-1.5 py-0.5 rounded bg-blue-900/80 text-blue-300 font-extrabold text-[10px] uppercase border border-blue-600/40 tracking-wider shrink-0">UK</span> <span>Study in United Kingdom</span></a></li>
                        <li><a  href="/usa" class="hover:text-blue-400 transition flex items-center gap-2.5"><span class="px-1.5 py-0.5 rounded bg-blue-900/80 text-blue-300 font-extrabold text-[10px] uppercase border border-blue-600/40 tracking-wider shrink-0">US</span> <span>Study in United States</span></a></li>
                        <li><a  href="/newzealand" class="hover:text-blue-400 transition flex items-center gap-2.5"><span class="px-1.5 py-0.5 rounded bg-blue-900/80 text-blue-300 font-extrabold text-[10px] uppercase border border-blue-600/40 tracking-wider shrink-0">NZ</span> <span>Study in New Zealand</span></a></li>
                        <li><a  href="/europe" class="hover:text-blue-400 transition flex items-center gap-2.5"><span class="px-1.5 py-0.5 rounded bg-blue-900/80 text-blue-300 font-extrabold text-[10px] uppercase border border-blue-600/40 tracking-wider shrink-0">EU</span> <span>Study in Europe</span></a></li>
                    </ul>
                </div>

                <!-- Col 4: Central Office & Support Hours (3 cols) -->
                <div class="lg:col-span-3 space-y-3">
                    <h4 class="text-xs font-bold text-white uppercase tracking-wider border-b border-blue-500/30 pb-2 inline-block">Headquarters</h4>
                    <ul class="space-y-2.5 text-xs text-gray-300">
                        <li class="flex items-start gap-2.5">
                            <div class="w-6 h-6 rounded-md bg-blue-900/60 border border-blue-700/50 flex items-center justify-center text-blue-400 text-[10px] shrink-0 mt-0.5"><i class="fas fa-map-marker-alt"></i></div>
                            <a href="https://maps.app.goo.gl/4uaCbrnNGFcTqChk9" target="_blank" rel="noopener noreferrer" class="hover:text-blue-400 transition underline underline-offset-2">2nd Floor, KL Tower, Boudhanath Sadak, Kathmandu 44600</a>
                        </li>
                        <li class="flex items-center gap-2.5">
                            <div class="w-6 h-6 rounded-md bg-blue-900/40 border border-blue-700/40 flex items-center justify-center text-blue-400 text-[10px] shrink-0"><i class="fas fa-phone-alt"></i></div>
                            <a href="tel:015928292" class="hover:text-white transition" target="_blank" rel="noopener noreferrer">01-5928292</a>
                        </li>
                        <li class="flex items-center gap-2.5">
                            <div class="w-6 h-6 rounded-md bg-emerald-900/40 border border-emerald-700/40 flex items-center justify-center text-emerald-400 text-[10px] shrink-0"><i class="fab fa-whatsapp"></i></div>
                            <a href="https://wa.me/9779768987156?text=Hello%20Dream%20Sky,%20I%20am%20interested%20in%20studying%20abroad." target="_blank" rel="noopener noreferrer" class="hover:text-emerald-400 transition">+977 9768987156 (Chat on WhatsApp)</a>
                        </li>
                        <li class="flex items-center gap-2.5">
                            <div class="w-6 h-6 rounded-md bg-blue-900/60 border border-blue-700/50 flex items-center justify-center text-blue-400 text-[10px] shrink-0"><i class="fas fa-envelope"></i></div>
                            <a href="mailto:info@dreamsky.edu.np" class="hover:text-white transition" target="_blank" rel="noopener noreferrer">info@dreamsky.edu.np</a>
                        </li>
                        <li class="flex items-center gap-2.5 text-[11px] text-gray-400 pt-1">
                            <i class="far fa-clock text-amber-400 text-xs"></i>
                            <span>Sun – Fri: 7:00 AM – 6:00 PM</span>
                        </li>
                    
                        <!-- Embedded Map in Footer for all pages -->
                        <li class="pt-2">
                            <div class="w-full h-32 rounded-xl overflow-hidden border border-white/10 relative">
                                <iframe src="https://maps.google.com/maps?q=2nd%20Floor%2C%20KL%20Tower%2C%20Boudhanath%20Sadak%2C%20Kathmandu%2044600&t=&z=17&ie=UTF8&iwloc=&output=embed" class="w-full h-full border-0" allowfullscreen="" loading="lazy" referrerpolicy="no-referrer-when-downgrade" title="DreamSky Location Map"></iframe>
                            </div>
                        </li>
</ul>
                </div>

            </div>

            <!-- Bottom Copyright Bar -->
            <div class="pt-6 flex flex-col sm:flex-row justify-between items-center gap-3 text-[11px] text-gray-400">
                <div>&copy; 2026 Dream Sky Education Consultancy. All rights reserved.</div>
                <div class="flex items-center gap-5 font-medium">
                    <a  href="/privacy" class="hover:text-white transition">Privacy Policy</a>
                    <a  href="/terms" class="hover:text-white transition">Terms of Service</a>
                    <a  href="/#home" class="w-8 h-8 rounded-xl bg-redAccent/30 hover:bg-redAccent text-rose-200 hover:text-white border border-rose-500/40 flex items-center justify-center transition-all duration-300" title="Back to top">
                        <i class="fas fa-chevron-up text-xs"></i>
                    </a>
                </div>
            </div>
        </div>
    </footer>

    <!-- JAVASCRIPT ENGINE -->
    <script>
        const hamburger = document.getElementById('hamburger');
        const mobileMenu = document.getElementById('mobileMenu');
        const mobileOverlay = document.getElementById('mobileOverlay');

        function toggleMobile() {
            if (!mobileMenu || !mobileOverlay) return;
            mobileMenu.classList.toggle('open');
            mobileOverlay.classList.toggle('active');
            document.body.style.overflow = mobileMenu.classList.contains('open') ? 'hidden' : '';
        }

        if (hamburger) hamburger.addEventListener('click', toggleMobile);
        if (mobileOverlay) mobileOverlay.addEventListener('click', toggleMobile);

        
    <\/script>
    
<!-- Header Glass Scroll Listener (Transitions exactly when scrolling past Hero Section) -->
    <script>
        (function() {
            const header = document.getElementById('header');
            const heroSection = document.getElementById('home') || document.querySelector('section');
            function updateHeaderScroll() {
                if (!header) return;
                const heroHeight = heroSection ? heroSection.offsetHeight : 600;
                const headerHeight = header.offsetHeight || 80;
                const threshold = Math.max(100, heroHeight - headerHeight);
                if (window.scrollY > threshold) {
                    header.classList.add('scrolled');
                } else {
                    header.classList.remove('scrolled');
                }
            }
            window.addEventListener('scroll', updateHeaderScroll);
            window.addEventListener('resize', updateHeaderScroll);
            updateHeaderScroll();
        })();
    <\/script>


    <script>window.__DREAMSKY_ROUTE__ = "/terms";<\/script>
    <!-- DreamSky CRM Bridge (Single Auth, React Router Sync & Real Inquiry Submission) -->
    <script id="dreamsky-site-bridge">
      (function () {
        var DEFAULT_DESTINATION = "";
        var currentAuthState = { isAuthenticated: false, dashboardPath: '/dashboard/super-admin' };
        var PARENT_ORIGIN = (function () {
          try {
            if (window.parent && window.parent.location && window.parent.location.origin && window.parent.location.origin !== 'null') {
              return window.parent.location.origin;
            }
          } catch (_) {}
          return '*';
        })();

        function postToParent(payload) {
          try {
            if (window.parent && window.parent !== window) {
              window.parent.postMessage(payload, PARENT_ORIGIN || '*');
            }
          } catch (_) {}
        }

        function updateLoginButtons(state) {
          currentAuthState = state || currentAuthState;
          var btns = document.querySelectorAll('button[onclick*="openAuthModal"]');
          btns.forEach(function (btn) {
            var oc = btn.getAttribute('onclick') || '';
            if (oc.indexOf("'login'") === -1 && oc.indexOf('"login"') === -1) return;
            if (currentAuthState.isAuthenticated) {
              btn.innerHTML = '<i class="fas fa-columns text-sm"></i> Go to Dashboard';
              btn.setAttribute('title', 'Return to CRM Dashboard');
            } else {
              btn.innerHTML = '<i class="fas fa-user-circle text-sm"></i> Login';
              btn.setAttribute('title', 'Sign in to DreamSky CRM');
            }
          });
        }

        window.openAuthModal = function (tab) {
          var t = String(tab || 'login').toLowerCase();
          if (t === 'login') {
            var menu = document.getElementById('mobileMenu');
            var overlay = document.getElementById('mobileOverlay');
            if (menu) menu.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
            document.body.style.overflow = '';
            postToParent({
              type: 'DREAMSKY_NAVIGATE',
              to: currentAuthState.isAuthenticated
                ? (currentAuthState.dashboardPath || '/dashboard/super-admin')
                : '/login',
            });
            return;
          }
          postToParent({
            type: 'DREAMSKY_OPEN_CONSULTATION',
            destination: DEFAULT_DESTINATION || '',
          });
        };

        window.closeAuthModal = function () {};
        window.switchAuthTab = function () {};

        // Intercept internal navigation links so React Router handles page transitions smoothly
        document.addEventListener('click', function (e) {
          var anchor = e.target && e.target.closest ? e.target.closest('a[href]') : null;
          if (!anchor) return;
          var href = anchor.getAttribute('href') || '';
          if (!href || href.startsWith('http://') || href.startsWith('https://') || href.startsWith('mailto:') || href.startsWith('tel:')) {
            return;
          }

          // Pure hash link on current page
          if (href.startsWith('#')) {
            e.preventDefault();
            var targetId = href.slice(1);
            var el = targetId ? document.getElementById(targetId) : null;
            if (el) {
              el.scrollIntoView({ behavior: 'smooth' });
            } else {
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            var menu = document.getElementById('mobileMenu');
            var overlay = document.getElementById('mobileOverlay');
            if (menu) menu.classList.remove('open');
            if (overlay) overlay.classList.remove('active');
            document.body.style.overflow = '';
            return;
          }

          if (href.startsWith('/')) {
            e.preventDefault();
            var menu2 = document.getElementById('mobileMenu');
            var overlay2 = document.getElementById('mobileOverlay');
            if (menu2) menu2.classList.remove('open');
            if (overlay2) overlay2.classList.remove('active');
            document.body.style.overflow = '';

            var parts = href.split('#');
            var targetPath = parts[0] || '/';
            var targetHash = parts[1] ? '#' + parts[1] : '';
            if (targetPath === window.__DREAMSKY_ROUTE__ && targetHash) {
              var hashEl = document.getElementById(targetHash.slice(1));
              if (hashEl) {
                hashEl.scrollIntoView({ behavior: 'smooth' });
                return;
              }
            }
            postToParent({ type: 'DREAMSKY_NAVIGATE', to: href });
          }
        });

        function showFormStatus(form, ok, text) {
          var box = form.querySelector('.dreamsky-form-status');
          if (!box) {
            box = document.createElement('div');
            box.className = 'dreamsky-form-status';
            box.style.marginTop = '10px';
            box.style.padding = '10px 12px';
            box.style.borderRadius = '12px';
            box.style.fontSize = '12px';
            box.style.fontWeight = '600';
            form.appendChild(box);
          }
          box.textContent = text;
          box.style.background = ok ? '#ECFDF5' : '#FEF2F2';
          box.style.color = ok ? '#065F46' : '#991B1B';
          box.style.border = ok ? '1px solid #A7F3D0' : '1px solid #FECACA';
        }

        function attachRealInquiryHandler(form) {
          if (!form || form.dataset.dreamskyBound === '1') return;
          form.dataset.dreamskyBound = '1';
          form.addEventListener('submit', async function (e) {
            e.preventDefault();
            var submitBtn = form.querySelector('button[type="submit"]');
            var originalBtnHtml = submitBtn ? submitBtn.innerHTML : '';

            var nameEl = form.querySelector('#name, input[type="text"]');
            var emailEl = form.querySelector('#email, input[type="email"]');
            var phoneEl = form.querySelector('#phone, input[type="tel"]');
            var selectEl = form.querySelector('#countrySelect, select');
            var msgEl = form.querySelector('#message, textarea');

            var name = nameEl ? String(nameEl.value || '').trim() : '';
            var phone = phoneEl ? String(phoneEl.value || '').trim() : '';
            var email = emailEl ? String(emailEl.value || '').trim() : '';
            var rawSelect = selectEl ? String(selectEl.value || '').trim() : '';
            var preferredCountry = DEFAULT_DESTINATION || rawSelect || '';
            var rawMsg = msgEl ? String(msgEl.value || '').trim() : '';
            var notesParts = [];
            if (DEFAULT_DESTINATION && rawSelect) {
              notesParts.push('Degree Level: ' + rawSelect);
            }
            if (rawMsg) notesParts.push(rawMsg);
            var message = notesParts.join(' | ') || ('Consultation request for ' + (preferredCountry || 'study abroad'));

            if (!name || !phone) {
              showFormStatus(form, false, 'Please fill in both your name and phone number.');
              return;
            }

            if (submitBtn) {
              submitBtn.disabled = true;
              submitBtn.style.opacity = '0.7';
              submitBtn.textContent = 'Submitting...';
            }

            try {
              var res = await fetch('/api/public/inquiry', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  name: name,
                  phone: phone,
                  email: email || undefined,
                  preferredCountry: preferredCountry || undefined,
                  message: message,
                }),
              });
              var json = {};
              try { json = await res.json(); } catch (_) {}
              if (!res.ok) {
                throw new Error((json && json.message) || 'Could not submit inquiry. Please try again.');
              }
              form.reset();
              showFormStatus(form, true, 'Thank you! Our senior counselor will contact you within 24 hours.');
            } catch (err) {
              showFormStatus(form, false, (err && err.message) || 'Submission failed. Please try again.');
            } finally {
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.style.opacity = '';
                submitBtn.innerHTML = originalBtnHtml;
              }
            }
          });
        }

        function initForms() {
          var contactForm = document.getElementById('contactForm');
          if (contactForm) attachRealInquiryHandler(contactForm);
          document.querySelectorAll('form[data-dreamsky-inquiry-form="true"]').forEach(attachRealInquiryHandler);
        }

        window.addEventListener('message', function (event) {
          if (event.source !== window.parent) return;
          if (PARENT_ORIGIN !== '*' && event.origin !== PARENT_ORIGIN) return;
          var data = event.data || {};
          if (data.type === 'DREAMSKY_AUTH_STATE') {
            updateLoginButtons(data);
          } else if (data.type === 'DREAMSKY_SCROLL_HASH' && data.hash) {
            var targetId = String(data.hash).replace(/^#/, '');
            var target = targetId ? document.getElementById(targetId) : null;
            if (target) {
              setTimeout(function () {
                target.scrollIntoView({ behavior: 'smooth' });
              }, 80);
            }
          }
        });

        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', initForms);
        } else {
          initForms();
        }
        postToParent({ type: 'DREAMSKY_IFRAME_READY' });
      })();
    <\/script>
</body>
</html>
`;export{e as default};