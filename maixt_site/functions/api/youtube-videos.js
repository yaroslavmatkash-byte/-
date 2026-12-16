
export async function onRequestGet() {
  try {
    const channelPage = await fetch(
      'https://www.youtube.com/@ДаЭтоМайкст',
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    );

    const html = await channelPage.text();

    const match =
      html.match(/"channelId":"(UC[\w-]{22})"/) ||
      html.match(/channel\/(UC[\w-]{22})/);

    if (!match) {
      throw new Error('Не удалось определить ID канала');
    }

    const channelId = match[1];

    const feedResponse = await fetch(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`
    );

    if (!feedResponse.ok) throw new Error('YouTube RSS error');

    const xml = await feedResponse.text();

    const decode = (s) => s
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#39;/g, "'");

    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];

    const videos = entries.slice(0, 6).map((entry) => {
      const content = entry[1];

      const id = content.match(/<yt:videoId>(.*?)<\/yt:videoId>/)?.[1];
      const title = content.match(/<title>([\s\S]*?)<\/title>/)?.[1];
      const published = content.match(/<published>(.*?)<\/published>/)?.[1];

      return {
        title: decode(title || 'Новое видео'),
        video: `https://www.youtube.com/watch?v=${id}`,
        image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
        published
      };
    }).filter(video => video.video.includes('watch?v='));

    return Response.json(
      { videos },
      { headers: { 'Cache-Control': 'public, max-age=300' } }
    );
  } catch (error) {
    return Response.json(
      { videos: [], error: error.message },
      { status: 500 }
    );
  }
}
