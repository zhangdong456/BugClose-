import { defineStore } from 'pinia'
import { login as apiLogin, getMe, changePassword } from '../api'

function readStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null')
  } catch {
    localStorage.removeItem('user')
    return null
  }
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: localStorage.getItem('token') || '',
    user: readStoredUser()
  }),
  getters: {
    isLoggedIn: (s) => !!s.token,
    isAdmin: (s) => s.user?.role === 'admin'
  },
  actions: {
    async login(username, password) {
      const data = await apiLogin({ username, password })
      this.token = data.token
      this.user = data.user
      localStorage.setItem('token', data.token)
      localStorage.setItem('user', JSON.stringify(data.user))
      return data.user
    },
    async refreshMe() {
      const data = await getMe()
      this.user = data.user
      localStorage.setItem('user', JSON.stringify(data.user))
      return data.user
    },
    async changePassword(oldPassword, newPassword) {
      await changePassword({ oldPassword, newPassword })
      if (this.user) {
        this.user.mustChangePassword = false
        localStorage.setItem('user', JSON.stringify(this.user))
      }
    },
    logout() {
      this.token = ''
      this.user = null
      localStorage.removeItem('token')
      localStorage.removeItem('user')
    }
  }
})
