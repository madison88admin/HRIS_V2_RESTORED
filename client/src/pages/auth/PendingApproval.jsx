import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../../store/authStore'
import { Card, Button } from '../../components/ui'

const PendingApproval = () => {
  const navigate = useNavigate()
  const { user, logout } = useAuthStore()
  const [isLoggingOut, setIsLoggingOut] = useState(false)

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true)
      await logout()
    } catch (err) {
      localStorage.removeItem('hris_token')
      localStorage.removeItem('hris_user')
    } finally {
      navigate('/login', { replace: true })
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <Card variant="default" padding="none" className="max-w-md w-full p-10 text-center">

        {/* Status Icon */}
        <div className="flex justify-center mb-6">
          <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-8 h-8 text-yellow-500"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </div>
        </div>

        {/* Title */}
        <h1 className="text-2xl font-bold text-gray-800 mb-3">
          Account Pending Approval
        </h1>

        {/* Message */}
        <p className="text-gray-500 text-sm leading-relaxed mb-2">
          Your account has been created successfully. An administrator will review and activate your account shortly.
        </p>
        <p className="text-gray-400 text-sm mb-8">
          You'll be able to log in once your account has been approved.
        </p>

        {/* Email Display */}
        {user ? (
          <div className="bg-gray-50 rounded-lg px-4 py-3 mb-8 text-sm text-gray-600">
            Logged in as:{' '}
            <span className="font-medium text-gray-800">
              {user.email}
            </span>
          </div>
        ) : null}

        {/* Logout Button */}
        <Button
          variant="secondary"
          onClick={handleLogout}
          isDisabled={isLoggingOut}
          isLoading={isLoggingOut}
          className="w-full justify-center"
        >
          Logout
        </Button>

        {/* Footer Email */}
        <p className="text-xs text-gray-400 mt-6">
          Need help? Contact HR at{' '}
          <a href="mailto:hr@madison88.com" className="text-blue-500 hover:underline">
            hr@madison88.com
          </a>
        </p>
      </Card>
    </div>
  )
}

export default PendingApproval
