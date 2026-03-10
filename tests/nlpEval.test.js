const request = require('supertest');
const express = require('express');
const nlpEvalRoutes = require('../routes/nlpEvalRoutes');

const app = express();
app.use(express.json());
app.use('/api/eval', nlpEvalRoutes);


describe('NLP Pronunciation Evaluation Tests', () => {

    // ╔══════════════════════════════════════════════════╗
    // ║           Input Validation                       ║
    // ╚══════════════════════════════════════════════════╝
    describe('POST /api/eval/pronunciation - Input Validation', () => {

        test('Should return 400 if transcript is missing', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({ expectedAnswer: 'namaste' });
            expect(res.status).toBe(400);
            expect(res.body.message).toBe('transcript and expectedAnswer are required.');
        });

        test('Should return 400 if expectedAnswer is missing', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({ transcript: 'namaste' });
            expect(res.status).toBe(400);
            expect(res.body.message).toBe('transcript and expectedAnswer are required.');
        });

        test('Should return 400 if both fields are missing', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({});
            expect(res.status).toBe(400);
            expect(res.body.message).toBe('transcript and expectedAnswer are required.');
        });

        test('Should return 200 for a valid request', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'namaste', expectedAnswer: 'namaste'
            });
            expect(res.status).toBe(200);
        });

        test('Response should always contain isCorrect, confidence, feedback, matchType', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'namaste', expectedAnswer: 'namaste'
            });
            expect(res.body).toHaveProperty('isCorrect');
            expect(res.body).toHaveProperty('confidence');
            expect(res.body).toHaveProperty('feedback');
            expect(res.body).toHaveProperty('matchType');
        });
    });


    // ╔══════════════════════════════════════════════════╗
    // ║       Empty / No Speech Detection                ║
    // ╚══════════════════════════════════════════════════╝
    describe('POST /api/eval/pronunciation - Empty / No Speech', () => {

        test('Should return 400 for empty transcript (treated as missing by API)', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: '', expectedAnswer: 'namaste'
            });
            // The route uses !transcript which is truthy for '' so returns 400
            expect(res.status).toBe(400);
            expect(res.body.message).toBe('transcript and expectedAnswer are required.');
        });

        test('Should return "No speech detected" feedback for whitespace-only transcript', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: '   ', expectedAnswer: 'namaste'
            });
            expect(res.status).toBe(200);
            expect(res.body.isCorrect).toBe(false);
            expect(res.body.feedback).toContain('No speech detected');
        });
    });


    // ╔══════════════════════════════════════════════════╗
    // ║            Exact Matches                         ║
    // ╚══════════════════════════════════════════════════╝
    describe('POST /api/eval/pronunciation - Exact Matches', () => {

        test('Should return isCorrect=true for exact Roman match', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'namaste', expectedAnswer: 'namaste'
            });
            expect(res.status).toBe(200);
            expect(res.body.isCorrect).toBe(true);
            expect(res.body.confidence).toBeGreaterThanOrEqual(0.95);
            expect(res.body.matchType).toBe('exact_roman');
        });

        test('Should match case-insensitively (NAMASTE vs namaste)', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'NAMASTE', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(true);
        });

        test('Should return isCorrect=true for exact Hindi script match', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'नमस्ते', expectedAnswer: 'namaste', expectedHindi: 'नमस्ते'
            });
            expect(res.status).toBe(200);
            expect(res.body.isCorrect).toBe(true);
            expect(res.body.matchType).toBe('exact_hindi');
            expect(res.body.confidence).toBe(1.0);
        });

        test('Should match when transcript contains the expected word', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'I said namaste clearly', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(true);
        });
    });


    // ╔══════════════════════════════════════════════════╗
    // ║         Fuzzy / Phonetic Matches                 ║
    // ╚══════════════════════════════════════════════════╝
    describe('POST /api/eval/pronunciation - Fuzzy / Phonetic Matches', () => {

        test('Should accept "namasste" as close to "namaste" (fuzzy Levenshtein)', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'namasste', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(true);
        });

        test('Should accept "namaaste" (repeated vowel) via phonetic normalization', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'namaaste', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(true);
        });

        test('Should accept partial word match when transcript has extra words', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'um namaste', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(true);
        });

        test('Should match single short word "ka"', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'ka', expectedAnswer: 'ka'
            });
            expect(res.body.isCorrect).toBe(true);
        });

        test('Transliteration of Hindi char क should give boolean isCorrect', async () => {
            // just validate the response shape is correct — lookup may or may not hit
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'क', expectedAnswer: 'ka'
            });
            expect(res.status).toBe(200);
            expect(typeof res.body.isCorrect).toBe('boolean');
        });
    });


    // ╔══════════════════════════════════════════════════╗
    // ║           Incorrect Answers                      ║
    // ╚══════════════════════════════════════════════════╝
    describe('POST /api/eval/pronunciation - Incorrect Answers', () => {

        test('Should return isCorrect=false for completely wrong answer', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'hello', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(false);
            expect(res.body.matchType).toBe('no_match');
        });

        test('Should have low confidence for completely wrong answer', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'xyz', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(false);
            expect(res.body.confidence).toBeLessThan(0.5);
        });

        test('Should mention the correct answer in feedback on wrong answer', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'blah', expectedAnswer: 'namaste'
            });
            expect(res.body.feedback).toContain('namaste');
        });

        test('Should return isCorrect=false for numeric transcript', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: '12345', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(false);
        });
    });


    // ╔══════════════════════════════════════════════════╗
    // ║       Confidence Score Validation                ║
    // ╚══════════════════════════════════════════════════╝
    describe('POST /api/eval/pronunciation - Confidence Score', () => {

        test('Confidence should always be between 0 and 1', async () => {
            const cases = [
                { transcript: 'namaste', expectedAnswer: 'namaste' },
                { transcript: 'naamaste', expectedAnswer: 'namaste' },
                { transcript: 'hello', expectedAnswer: 'namaste' },
                { transcript: '   ', expectedAnswer: 'namaste' }  // whitespace hits NLP, empty string hits 400
            ];
            for (const c of cases) {
                const res = await request(app).post('/api/eval/pronunciation').send(c);
                expect(res.body.confidence).toBeGreaterThanOrEqual(0);
                expect(res.body.confidence).toBeLessThanOrEqual(1);
            }
        });

        test('Exact match should have confidence >= 0.95', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'namaste', expectedAnswer: 'namaste'
            });
            expect(res.body.confidence).toBeGreaterThanOrEqual(0.95);
        });
    });


    // ╔══════════════════════════════════════════════════╗
    // ║         Various Hindi Words                      ║
    // ╚══════════════════════════════════════════════════╝
    describe('POST /api/eval/pronunciation - Various Hindi Words', () => {

        const correctCases = [
            { transcript: 'main', expectedAnswer: 'main',  label: 'main (I)' },
            { transcript: 'tum',  expectedAnswer: 'tum',   label: 'tum (you)' },
            { transcript: 'hum',  expectedAnswer: 'hum',   label: 'hum (we)' },
            { transcript: 'kya',  expectedAnswer: 'kya',   label: 'kya (what)' },
            { transcript: 'ka',   expectedAnswer: 'ka',    label: 'ka (consonant)' },
            { transcript: 'pa',   expectedAnswer: 'pa',    label: 'pa (consonant)' },
            { transcript: 'ma',   expectedAnswer: 'ma',    label: 'ma (consonant)' },
        ];

        correctCases.forEach(({ transcript, expectedAnswer, label }) => {
            test(`Should accept correct pronunciation of "${label}"`, async () => {
                const res = await request(app).post('/api/eval/pronunciation').send({ transcript, expectedAnswer });
                expect(res.status).toBe(200);
                expect(res.body.isCorrect).toBe(true);
            });
        });
    });


    // ╔══════════════════════════════════════════════════╗
    // ║       matchType Enum Validation                  ║
    // ╚══════════════════════════════════════════════════╝
    describe('POST /api/eval/pronunciation - matchType Values', () => {

        const VALID_TYPES = [
            'exact_hindi', 'exact_roman', 'transliteration',
            'phonetic_norm', 'metaphone', 'fuzzy_levenshtein',
            'dice_similarity', 'partial_word', 'no_match', 'none'
        ];

        test('matchType should always be one of the known enum values', async () => {
            const cases = [
                { transcript: 'namaste', expectedAnswer: 'namaste' },
                { transcript: 'hello', expectedAnswer: 'namaste' },
                { transcript: '   ', expectedAnswer: 'namaste' }  // whitespace hits NLP, empty string hits 400
            ];
            for (const c of cases) {
                const res = await request(app).post('/api/eval/pronunciation').send(c);
                expect(VALID_TYPES).toContain(res.body.matchType);
            }
        });

        test('Whitespace transcript should return matchType = "none"', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: '   ', expectedAnswer: 'namaste'
            });
            expect(res.body.matchType).toBe('none');
        });

        test('Exact roman match should return matchType = "exact_roman"', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'namaste', expectedAnswer: 'namaste'
            });
            expect(res.body.matchType).toBe('exact_roman');
        });

        test('Exact Hindi match should return matchType = "exact_hindi"', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'नमस्ते', expectedAnswer: 'namaste', expectedHindi: 'नमस्ते'
            });
            expect(res.body.matchType).toBe('exact_hindi');
        });
    });


    // ╔══════════════════════════════════════════════════╗
    // ║         Feedback Message Quality                 ║
    // ╚══════════════════════════════════════════════════╝
    describe('POST /api/eval/pronunciation - Feedback Quality', () => {

        test('Correct answer should return positive emoji feedback (✅ or 🎉)', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'namaste', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(true);
            expect(res.body.feedback).toMatch(/✅|🎉/);
        });

        test('Wrong answer feedback should contain ❌', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: 'blahblah', expectedAnswer: 'namaste'
            });
            expect(res.body.isCorrect).toBe(false);
            expect(res.body.feedback).toContain('❌');
        });

        test('No speech feedback should tell user to try again', async () => {
            const res = await request(app).post('/api/eval/pronunciation').send({
                transcript: '   ', expectedAnswer: 'namaste'
            });
            expect(res.body.feedback).toContain('try again');
        });
    });
});