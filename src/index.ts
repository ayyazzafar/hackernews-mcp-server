import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({
    name: "hn-mcp-server",
    version: "1.0.0",
});

server.registerTool(
    "get_trending",
    {
        title: "Get Trending Stories",
        description: "Get the current top stories from Hacker News",
        inputSchema: {
            count: z.number().optional().default(10).describe("Number of stories to fetch (max 30)"),
        },
    },
    async ({ count }) => {
        // Hacker News API returns an array of story IDs
        const res = await fetch(
            "https://hacker-news.firebaseio.com/v0/topstories.json"
        );
        const ids: number[] = await res.json();

        // Fetch details for the top stories
        const topIds = ids.slice(0, Math.min(count, 30));
        const stories = await Promise.all(
            topIds.map(async (id) => {
                const storyRes = await fetch(
                    `https://hacker-news.firebaseio.com/v0/item/${id}.json`
                );
                return storyRes.json();
            })
        );

        // Format the results
        const formatted = stories
            .map(
                (s, i) =>
                    `${i + 1}. [ID: ${s.id}] ${s.title} (${s.score} points, ${s.descendants || 0} comments)\n   ${s.url || "https://news.ycombinator.com/item?id=" + s.id}`
            )
            .join("\n\n");

        return {
            content: [{ type: "text", text: formatted }],
        };
    }
);


server.registerTool(
    "search_stories",
    {
        title: "Search Hacker News",
        description: "Search Hacker News stories by keyword",
        inputSchema: {
            query: z.string().describe("Search query"),
            count: z.number().optional().default(10).describe("Number of results (max 30)"),
        },
    },
    async ({ query, count }) => {
        const res = await fetch(
            `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=${Math.min(count, 30)}`
        );
        const data = await res.json();

        if (data.hits.length === 0) {
            return {
                content: [{ type: "text", text: `No stories found for "${query}"` }],
            };
        }

        const formatted = data.hits
            .map(
                (hit: any, i: number) =>
                    `${i + 1}. [ID: ${hit.objectID}] ${hit.title} (${hit.points || 0} points, ${hit.num_comments || 0} comments)\n   ${hit.url || "https://news.ycombinator.com/item?id=" + hit.objectID}`
            )
            .join("\n\n");

        return {
            content: [{ type: "text", text: formatted }],
        };
    }
);


server.registerTool(
    "get_story_details",
    {
        title: "Get Story Details",
        description: "Get full details and top comments for a specific Hacker News story",
        inputSchema: {
            storyId: z.number().describe("The Hacker News story ID"),
        },
    },
    async ({ storyId }) => {
        const res = await fetch(
            `https://hacker-news.firebaseio.com/v0/item/${storyId}.json`
        );
        const story = await res.json();

        if (!story || story.dead || story.deleted) {
            return {
                content: [{ type: "text", text: `Story ${storyId} not found or has been removed.` }],
            };
        }

        // Fetch top 5 comments
        const commentIds = (story.kids || []).slice(0, 5);
        const comments = await Promise.all(
            commentIds.map(async (id: number) => {
                const commentRes = await fetch(
                    `https://hacker-news.firebaseio.com/v0/item/${id}.json`
                );
                return commentRes.json();
            })
        );

        let text = `## ${story.title}\n\n`;
        text += `- Score: ${story.score} points\n`;
        text += `- Author: ${story.by}\n`;
        text += `- Comments: ${story.descendants || 0}\n`;
        text += `- URL: ${story.url || "N/A"}\n`;
        text += `- HN Link: https://news.ycombinator.com/item?id=${story.id}\n\n`;
        text += `### Top Comments\n\n`;

        comments.forEach((c: any, i: number) => {
            if (c && c.text && !c.dead && !c.deleted) {
                const cleanText = c.text.replace(/<[^>]*>/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
                text += `**${i + 1}. ${c.by}:**\n${cleanText}\n\n`;
            }
        });

        return {
            content: [{ type: "text", text }],
        };
    }
);

async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
}

main().catch(console.error);