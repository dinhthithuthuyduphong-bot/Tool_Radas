import { callApi } from '../../server/call-api.js';

// API TnR ở đây là giả định. Chỉ file này biết định dạng của TnR, giao diện dùng các trường trả về bên dưới.
export default function create({ config }) {
  return {
    title: 'Ticket TnR',
    routes: {
      async 'GET /list'() {
        const res = await callApi('TnR', `${config.tnr.baseUrl}/api/tickets`);
        const { tickets } = await res.json();
        return tickets.map((t) => ({
          id: t.key,
          title: t.summary,
          description: t.description,
          status: t.status,
          priority: t.priority,
          assignee: t.assignee,
          updatedAt: t.updated_at,
          url: t.url,
        }));
      },
    },
  };
}
