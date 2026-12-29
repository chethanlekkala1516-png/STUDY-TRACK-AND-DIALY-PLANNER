import React from 'react';
import { Outlet } from 'react-router-dom';
import { Sparkles } from 'lucide-react';

export function AuthLayout() {
  return (
    <div className="min-h-screen w-full flex flex-col justify-center items-center px-4 py-6 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] bg-gradient-to-br from-indigo-50/50 via-white to-violet-50/50 dark:from-gray-950 dark:via-gray-900 dark:to-indigo-950/20">
      <div className="w-full max-w-md space-y-4">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center space-y-1.5">
          <div className="h-11 w-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-lg shadow-indigo-500/25">
            <Sparkles className="h-5 w-5" />
          </div>
          <h1 className="text-2xl font-black tracking-tight bg-gradient-to-r from-indigo-600 to-violet-600 bg-clip-text text-transparent">
            STUDYFLOW
          </h1>
          <p className="text-xs text-gray-500 dark:text-gray-400 font-medium tracking-wide">
            Plan Smart. Study Better. Achieve More.
          </p>
        </div>

        {/* Auth form outlet */}
        <div className="bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 rounded-2xl p-6 sm:p-7 shadow-xl shadow-gray-200/50 dark:shadow-none">
          <Outlet />
        </div>

        <p className="text-center text-xs text-gray-400 dark:text-gray-500">
          STUDYFLOW &copy; {new Date().getFullYear()} — Student Productivity Platform
        </p>
      </div>
    </div>
  );
}
