import axios, { AxiosInstance, AxiosError } from 'axios';

const API_PREFIX = '/api/v1';

class ApiClient {
  private client: AxiosInstance;
  private refreshPromise: Promise<boolean> | null = null;

  constructor() {
    this.client = axios.create({
      baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001',
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor
    this.client.interceptors.request.use(
      (config) => {
        const token = this.getToken();
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Response interceptor
    this.client.interceptors.response.use(
      (response) => response,
      async (error: AxiosError) => {
        const config = error.config as (AxiosError['config'] & { _retry?: boolean }) | undefined;
        const requestUrl = config?.url ?? '';
        const isCredentialRequest =
          requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');
        // A failed sign-in must stay on the form. Reloading here clears the error.
        if (error.response?.status === 401 && config && !config._retry && !isCredentialRequest) {
          config._retry = true;
          const refreshed = await this.refreshToken();
          if (refreshed) {
            return this.client.request(config);
          }
          this.logout();
        }
        return Promise.reject(error);
      }
    );
  }

  private getToken(): string | null {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('accessToken');
    }
    return null;
  }

  private setToken(token: string): void {
    if (typeof window !== 'undefined') {
      localStorage.setItem('accessToken', token);
    }
  }

  private getRefreshToken(): string | null {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('refreshToken');
    }
    return null;
  }

  private setRefreshToken(token: string): void {
    if (typeof window !== 'undefined') {
      localStorage.setItem('refreshToken', token);
    }
  }

  private refreshToken(): Promise<boolean> {
    if (!this.refreshPromise) {
      this.refreshPromise = this.performRefresh().finally(() => {
        this.refreshPromise = null;
      });
    }
    return this.refreshPromise;
  }

  private async performRefresh(): Promise<boolean> {
    try {
      const refreshToken = this.getRefreshToken();
      const userId = this.getUserId();

      if (!refreshToken || !userId) return false;

      const baseURL = this.client.defaults.baseURL || 'http://localhost:3001';
      const response = await axios.post(`${baseURL}${API_PREFIX}/auth/refresh`, {
        refreshToken,
        userId,
      });

      this.setToken(response.data.accessToken);
      this.setRefreshToken(response.data.refreshToken);
      return true;
    } catch (error) {
      return false;
    }
  }

  private getUserId(): string | null {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('userId');
    }
    return null;
  }

  private logout(): void {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      localStorage.removeItem('userId');
      // Not a component, so no router here; a full reload also clears in-memory state after logout.
      window.location.href = '/auth/login';
    }
  }

  // Auth methods
  async register(data: any) {
    const response = await this.client.post(`${API_PREFIX}/auth/register`, data);
    this.setToken(response.data.accessToken);
    this.setRefreshToken(response.data.refreshToken);
    localStorage.setItem('userId', response.data.user.id);
    return response.data;
  }

  async login(data: any) {
    const response = await this.client.post(`${API_PREFIX}/auth/login`, data);
    this.setToken(response.data.accessToken);
    this.setRefreshToken(response.data.refreshToken);
    localStorage.setItem('userId', response.data.user.id);
    return response.data;
  }

  async logoutUser() {
    await this.client.post(`${API_PREFIX}/auth/logout`);
    this.logout();
  }

  // User methods
  async getCurrentUser() {
    const response = await this.client.get(`${API_PREFIX}/users/me`);
    return response.data;
  }

  async updateProfile(data: any) {
    const response = await this.client.put(`${API_PREFIX}/users/me`, data);
    return response.data;
  }

  async searchUsers(query: string) {
    const response = await this.client.get(
      `${API_PREFIX}/users/search?q=${encodeURIComponent(query)}`
    );
    return response.data;
  }

  // Workspace methods
  async getWorkspaces() {
    const response = await this.client.get(`${API_PREFIX}/workspaces/my`);
    return response.data;
  }

  async getWorkspace(id: string) {
    const response = await this.client.get(`${API_PREFIX}/workspaces/${id}`);
    return response.data;
  }

  async createWorkspace(data: any) {
    const response = await this.client.post(`${API_PREFIX}/workspaces`, data);
    return response.data;
  }

  async updateWorkspace(id: string, data: any) {
    const response = await this.client.put(`${API_PREFIX}/workspaces/${id}`, data);
    return response.data;
  }

  async addWorkspaceMember(workspaceId: string, userId: string, role?: string) {
    const response = await this.client.post(`${API_PREFIX}/workspaces/${workspaceId}/members`, {
      userId,
      role,
    });
    return response.data;
  }

  // Channel methods
  async getChannels(workspaceId: string) {
    const response = await this.client.get(`${API_PREFIX}/channels/workspace/${workspaceId}/my`);
    return response.data;
  }

  async getChannel(id: string) {
    const response = await this.client.get(`${API_PREFIX}/channels/${id}`);
    return response.data;
  }

  async createChannel(data: any) {
    const response = await this.client.post(`${API_PREFIX}/channels`, data);
    return response.data;
  }

  async updateChannel(id: string, data: any) {
    const response = await this.client.put(`${API_PREFIX}/channels/${id}`, data);
    return response.data;
  }

  async addChannelMember(channelId: string, userId: string) {
    const response = await this.client.post(`${API_PREFIX}/channels/${channelId}/members`, { userId });
    return response.data;
  }

  async getWorkspaceChannels(workspaceId: string) {
    const response = await this.client.get(`${API_PREFIX}/channels/workspace/${workspaceId}`);
    return response.data;
  }

  async removeChannelMember(channelId: string, userId: string) {
    const response = await this.client.delete(`${API_PREFIX}/channels/${channelId}/members/${userId}`);
    return response.data;
  }

  async sendMessage(data: { content: string; type: string; channelId: string; workspaceId: string }) {
    const response = await this.client.post(`${API_PREFIX}/messages`, data);
    return response.data;
  }

  async deleteMessage(id: string) {
    const response = await this.client.delete(`${API_PREFIX}/messages/${id}`);
    return response.data;
  }

  // Message methods
  async getMessages(channelId: string, page: number = 1, limit: number = 50) {
    const response = await this.client.get(
      `${API_PREFIX}/messages/channel/${channelId}?page=${page}&limit=${limit}`
    );
    return response.data;
  }

  async getThreadReplies(parentId: string, page: number = 1) {
    const response = await this.client.get(`${API_PREFIX}/messages/thread/${parentId}?page=${page}`);
    return response.data;
  }

  async searchMessages(workspaceId: string, query: string) {
    const response = await this.client.get(
      `${API_PREFIX}/messages/search/${workspaceId}?query=${encodeURIComponent(query)}`
    );
    return response.data;
  }

  // File methods
  async uploadFile(file: File) {
    const formData = new FormData();
    formData.append('file', file);

    const response = await this.client.post(`${API_PREFIX}/files/upload`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  }

  async uploadFiles(files: File[]) {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));

    const response = await this.client.post(`${API_PREFIX}/files/upload-multiple`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data;
  }
}

export const apiClient = new ApiClient();
