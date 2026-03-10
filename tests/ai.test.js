// Mock axios BEFORE importing routes
jest.mock('axios');
const axios = require('axios');

const request = require('supertest');
const express = require('express');
const aiRoutes = require('../routes/aiRoutes');

const app = express();
app.use(express.json());
app.use('/api/ai', aiRoutes);

process.env.GROQ_API_KEY = 'test-groq-api-key';

const mockGroqResponse = (text) => ({
    data: { choices: [{ message: { content: text } }] }
});

const mockGroqError = (msg = 'Groq API error') => {
    const err = new Error(msg);
    err.response = { data: { error: { message: msg } } };
    return err;
};

beforeEach(() => {
    jest.clearAllMocks();
});

describe('AI Routes Tests', () => {

    // ╔══════════════════════════════════════════════════════╗
    // ║         POST /api/ai/daily-plan                     ║
    // ╚══════════════════════════════════════════════════════╝
    describe('POST /api/ai/daily-plan - Daily Study Plan', () => {

        test('Should return a plan when goal not yet met and next lesson exists', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('📚 Start Lesson 1: Vowels Part 1!'));
            const res = await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [], streak: 3, dailyGoalMinutes: 10, lessonScores: [], todayProgress: 0
            });
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(typeof res.body.plan).toBe('string');
            expect(res.body.plan.length).toBeGreaterThan(0);
        });

        test('Should congratulate when daily goal is already met', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('🎉 You hit your goal today!'));
            const res = await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [1, 2, 3], streak: 5, dailyGoalMinutes: 10, lessonScores: [], todayProgress: 15
            });
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
        });

        test('Should prompt to review weak lesson when score below 70%', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('📖 Review Lesson 2!'));
            const res = await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [1, 2], streak: 2, dailyGoalMinutes: 10,
                lessonScores: [{ lessonId: 1, score: 90 }, { lessonId: 2, score: 45 }],
                todayProgress: 0
            });
            expect(res.status).toBe(200);
            // Verify prompt contains weak lesson details
            const payload = axios.post.mock.calls[0][1];
            expect(payload.messages[0].content).toContain('45');
            expect(payload.messages[0].content).toContain('Vowels Part 2');
        });

        test('Should suggest revision when all 45 lessons completed', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('🏆 All lessons done! Try the Grand Review.'));
            const allLessons = Array.from({ length: 45 }, (_, i) => i + 1);
            const res = await request(app).post('/api/ai/daily-plan').send({
                completedLessons: allLessons, streak: 30, dailyGoalMinutes: 5, lessonScores: [], todayProgress: 0
            });
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
        });

        test('Should return fallback message when Groq returns empty choices', async () => {
            axios.post.mockResolvedValueOnce({ data: { choices: [] } });
            const res = await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [], streak: 0, dailyGoalMinutes: 5, lessonScores: [], todayProgress: 0
            });
            expect(res.status).toBe(200);
            expect(res.body.plan).toBe('Keep up the great work! Try completing one new lesson today.');
        });

        test('Should call Groq with correct model and max_tokens', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Study!'));
            await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [], streak: 0, dailyGoalMinutes: 5, lessonScores: [], todayProgress: 0
            });
            const payload = axios.post.mock.calls[0][1];
            expect(payload.model).toBe('llama-3.3-70b-versatile');
            expect(payload.max_tokens).toBe(120);
        });

        test('Should call Groq with correct Authorization header', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Study!'));
            await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [], streak: 0, dailyGoalMinutes: 5, lessonScores: [], todayProgress: 0
            });
            const headers = axios.post.mock.calls[0][2].headers;
            expect(headers.Authorization).toBe('Bearer test-groq-api-key');
        });

        test('Should return 500 when Groq API fails', async () => {
            axios.post.mockRejectedValueOnce(mockGroqError('Rate limit exceeded'));
            const res = await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [], streak: 0, dailyGoalMinutes: 5, lessonScores: [], todayProgress: 0
            });
            expect(res.status).toBe(500);
            expect(res.body.message).toBe('Server Error');
        });

        test('Should handle completely empty request body without crashing', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Start learning today!'));
            const res = await request(app).post('/api/ai/daily-plan').send({});
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
        });

        test('Should include remaining minutes in prompt', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Try Lesson 4!'));
            await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [1, 2, 3], streak: 1, dailyGoalMinutes: 20,
                lessonScores: [], todayProgress: 8   // 12 min remaining
            });
            const prompt = axios.post.mock.calls[0][1].messages[0].content;
            expect(prompt).toContain('12');
        });

        test('Should include streak value in prompt', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Keep your streak!'));
            await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [], streak: 7, dailyGoalMinutes: 5, lessonScores: [], todayProgress: 0
            });
            const prompt = axios.post.mock.calls[0][1].messages[0].content;
            expect(prompt).toContain('7');
        });

        test('Should include goal-met congratulation instruction when goal met', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Great job!'));
            await request(app).post('/api/ai/daily-plan').send({
                completedLessons: [], streak: 0, dailyGoalMinutes: 5, lessonScores: [], todayProgress: 10
            });
            const prompt = axios.post.mock.calls[0][1].messages[0].content;
            expect(prompt).toContain('COMPLETED');
        });
    });


    // ╔══════════════════════════════════════════════════════╗
    // ║          POST /api/ai/chat - LinguaBot              ║
    // ╚══════════════════════════════════════════════════════╝
    describe('POST /api/ai/chat - LinguaBot Chat', () => {

        test('Should return a reply for a valid message', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Namaste means Hello! 🙏'));
            const res = await request(app).post('/api/ai/chat').send({
                message: 'What does namaste mean?', history: [], userProgress: {}, userInfo: {}
            });
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.reply).toBe('Namaste means Hello! 🙏');
        });

        test('Should return 400 if message field is missing', async () => {
            const res = await request(app).post('/api/ai/chat').send({
                history: [], userProgress: {}
            });
            expect(res.status).toBe(400);
            expect(res.body.message).toBe('Message is required.');
        });

        test('Should return 400 if message is whitespace only', async () => {
            const res = await request(app).post('/api/ai/chat').send({
                message: '   ', history: []
            });
            expect(res.status).toBe(400);
            expect(res.body.message).toBe('Message is required.');
        });

        test('Should pass last 6 messages of history to Groq', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Great question!'));
            const history = Array.from({ length: 8 }, (_, i) => ({
                role: i % 2 === 0 ? 'user' : 'assistant',
                content: `Message ${i}`
            }));
            await request(app).post('/api/ai/chat').send({ message: 'Tell me more', history });
            const messages = axios.post.mock.calls[0][1].messages;
            // system prompt (1) + last 6 history + current message (1) = 8
            expect(messages.length).toBe(8);
        });

        test('Should embed user progress into system prompt', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Based on your progress...'));
            await request(app).post('/api/ai/chat').send({
                message: 'What should I study?', history: [],
                userProgress: { completedLessons: [1, 2, 3], streak: 5, todayProgress: 10, dailyGoalMinutes: 20, lessonScores: [] },
                userInfo: { username: 'testuser' }
            });
            const systemPrompt = axios.post.mock.calls[0][1].messages[0].content;
            expect(systemPrompt).toContain('5');         // streak
            expect(systemPrompt).toContain('testuser');  // username
        });

        test('Should embed user fullName, age and gender in system prompt', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Hi!'));
            await request(app).post('/api/ai/chat').send({
                message: 'Hello', history: [], userProgress: {},
                userInfo: { fullName: 'Priya Sharma', age: 22, gender: 'female' }
            });
            const systemPrompt = axios.post.mock.calls[0][1].messages[0].content;
            expect(systemPrompt).toContain('Priya Sharma');
            expect(systemPrompt).toContain('22');
            expect(systemPrompt).toContain('female');
        });

        test('Should list weak lessons (score < 70%) in system prompt', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Review your weak lessons!'));
            await request(app).post('/api/ai/chat').send({
                message: 'Help me improve', history: [],
                userProgress: {
                    completedLessons: [1, 2],
                    lessonScores: [{ lessonId: 1, score: 50 }, { lessonId: 2, score: 90 }]
                },
                userInfo: {}
            });
            const systemPrompt = axios.post.mock.calls[0][1].messages[0].content;
            expect(systemPrompt).toContain('Lesson 1');
            expect(systemPrompt).toContain('50%');
        });

        test('Should mention next uncompleted lesson in system prompt', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Try Lesson 4!'));
            await request(app).post('/api/ai/chat').send({
                message: 'What next?', history: [],
                userProgress: { completedLessons: [1, 2, 3], lessonScores: [] },
                userInfo: {}
            });
            const systemPrompt = axios.post.mock.calls[0][1].messages[0].content;
            expect(systemPrompt).toContain('Lesson 4');
            expect(systemPrompt).toContain('Consonants 1');
        });

        test('Should show all-completed message when all 45 lessons done', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('All done!'));
            const allLessons = Array.from({ length: 45 }, (_, i) => i + 1);
            await request(app).post('/api/ai/chat').send({
                message: 'What next?', history: [],
                userProgress: { completedLessons: allLessons, lessonScores: [] },
                userInfo: {}
            });
            const systemPrompt = axios.post.mock.calls[0][1].messages[0].content;
            expect(systemPrompt).toContain('All 45 lessons completed!');
        });

        test('Should call Groq with correct model and max_tokens for chat', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Hello!'));
            await request(app).post('/api/ai/chat').send({
                message: 'Hi', history: [], userProgress: {}, userInfo: {}
            });
            const payload = axios.post.mock.calls[0][1];
            expect(payload.model).toBe('llama-3.3-70b-versatile');
            expect(payload.max_tokens).toBe(200);
        });

        test('Should return fallback reply when Groq choices are empty', async () => {
            axios.post.mockResolvedValueOnce({ data: { choices: [] } });
            const res = await request(app).post('/api/ai/chat').send({
                message: 'Hello', history: [], userProgress: {}, userInfo: {}
            });
            expect(res.status).toBe(200);
            expect(res.body.reply).toContain("having trouble");
        });

        test('Should return 500 when Groq API throws an error', async () => {
            axios.post.mockRejectedValueOnce(mockGroqError('Service unavailable'));
            const res = await request(app).post('/api/ai/chat').send({
                message: 'Hello', history: [], userProgress: {}, userInfo: {}
            });
            expect(res.status).toBe(500);
            expect(res.body.message).toBe('Server Error');
        });

        test('Should work with no conversation history', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Sure, let me help!'));
            const res = await request(app).post('/api/ai/chat').send({
                message: 'Teach me Hindi', history: []
            });
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
        });

        test('Should handle missing userProgress gracefully without crashing', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Hello!'));
            const res = await request(app).post('/api/ai/chat').send({ message: 'Hi' });
            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
        });

        test('Should use "None — all good!" when no weak lessons exist', async () => {
            axios.post.mockResolvedValueOnce(mockGroqResponse('Great work!'));
            await request(app).post('/api/ai/chat').send({
                message: 'How am I doing?', history: [],
                userProgress: {
                    completedLessons: [1, 2],
                    lessonScores: [{ lessonId: 1, score: 80 }, { lessonId: 2, score: 90 }]
                },
                userInfo: {}
            });
            const systemPrompt = axios.post.mock.calls[0][1].messages[0].content;
            expect(systemPrompt).toContain('None — all good!');
        });
    });
});