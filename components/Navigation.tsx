"use client";

import { useSession, signIn, signOut } from "next-auth/react";
import Link from "next/link";
import { useState } from "react";
import { Menu, X, User, LogOut, Image as ImageIcon, Shield, Camera, Gamepad2, Mountain } from "lucide-react";

// The bar over the React pages (Picture Book, sign-in, profile, admin). The front door (/) is plain HTML
// with its own header, so this bar never appears there.
export default function Navigation() {
  const { data: session, status } = useSession();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <nav className="bg-white shadow-sm text-gray-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Left Side: Menu, Logo & Weather */}
          <div className="flex items-center gap-4">
            {status === "loading" ? (
              <div className="h-8 w-8 animate-pulse bg-gray-200 rounded-full"></div>
            ) : status === "authenticated" ? (
              <div className="relative">
                <button
                  onClick={() => setIsMenuOpen(!isMenuOpen)}
                  className={`p-2 rounded-md hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-indigo-500 text-gray-600 hover:text-gray-900 hover:bg-gray-100`}
                >
                  {isMenuOpen ? (
                    <X className="h-6 w-6" />
                  ) : (
                    <Menu className="h-6 w-6" />
                  )}
                </button>

                {isMenuOpen && (
                  <div className="absolute left-0 mt-2 w-48 rounded-md shadow-lg bg-white ring-1 ring-black ring-opacity-5 z-50">
                    <div className="py-1" role="menu" aria-orientation="vertical">
                      <div className="px-4 py-2 text-sm text-gray-500 border-b">
                        Signed in as<br />
                        <span className="font-medium text-gray-900 truncate block">{session.user?.email}</span>
                      </div>
                      
                      <Link
                        href="/profile"
                        className="flex items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                        role="menuitem"
                        onClick={() => setIsMenuOpen(false)}
                      >
                        <User className="mr-3 h-4 w-4" />
                        Profile
                      </Link>

                      <Link
                        href="/pictures"
                        className="flex items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                        role="menuitem"
                        onClick={() => setIsMenuOpen(false)}
                      >
                        <ImageIcon className="mr-3 h-4 w-4 text-blue-600" />
                        Picture Book
                      </Link>

                      <Link
                        href="/hikes"
                        className="flex items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                        role="menuitem"
                        onClick={() => setIsMenuOpen(false)}
                      >
                        <Mountain className="mr-3 h-4 w-4 text-emerald-700" />
                        Hikes
                      </Link>

                      <a
                        href="/games/index.html"
                        className="flex items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                        role="menuitem"
                        onClick={() => setIsMenuOpen(false)}
                      >
                        <Gamepad2 className="mr-3 h-4 w-4 text-purple-600" />
                        Retro Games
                      </a>

                      {session.user?.role === 'admin' && (
                        <Link
                          href="/admin"
                          className="flex items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                          role="menuitem"
                          onClick={() => setIsMenuOpen(false)}
                        >
                          <Shield className="mr-3 h-4 w-4" />
                          Admin
                        </Link>
                      )}

                      <button
                        onClick={() => {
                          setIsMenuOpen(false);
                          signOut();
                        }}
                        className="flex w-full items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 text-left"
                        role="menuitem"
                      >
                        <LogOut className="mr-3 h-4 w-4" />
                        Sign out
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => signIn()}
                className="font-medium text-sm whitespace-nowrap text-gray-600 hover:text-gray-900"
              >
                Sign in
              </button>
            )}

            {/* Logo next to menu. A plain link on purpose: the front door is not a React page, so it needs a full page load. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="flex-shrink-0 flex items-center ml-2">
              <span className="text-base sm:text-xl font-bold whitespace-nowrap text-gray-800">Travel Tracker</span>
            </a>
          </div>

          {/* Right Side: Quick Picture Book Link */}
          <div className="flex items-center space-x-2 sm:space-x-3">
            <Link
              href="/hikes"
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
            >
              <Mountain className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Hikes</span>
            </Link>
            <Link
              href="/pictures"
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200"
            >
              <Camera className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Picture Book</span>
            </Link>
          </div>
        </div>
      </div>
    </nav>
  );
}
