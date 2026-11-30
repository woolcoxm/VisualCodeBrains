#include <windows.h>
#include <stdio.h>
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")

const int CELL = 100;
const int MAP_H = 10;
const int MAP_W = 13;
int map[MAP_H][MAP_W] = {
    {1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1},
    {1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1},
    {1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1},
    {1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1},
    {1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1},
    {1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1},
    {1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 1},
    {1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1},
    {1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1},
    {1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1}
};

int enemyX = 632;
int enemyY = 768;
int enemyHealth = 3;
int hitFlash = 0;
int playerHealth = 10;
int attackTimer = 0;
int enemy2X = 550;
int enemy2Y = 800;
int enemy2Health = 3;
void drawRoom(HDC dc, RECT r, int playerX, int playerY) {
    FillRect(dc, &r, (HBRUSH)GetStockObject(BLACK_BRUSH));
    int horizon = r.bottom / 2;
    HBRUSH ceilingBrush = CreateSolidBrush(RGB(0, 0, 0));
    HBRUSH floorBrush = CreateSolidBrush(RGB(150, 150, 150));
    RECT ceiling;
    ceiling.left = 0;
    ceiling.top = 0;
    ceiling.right = r.right;
    ceiling.bottom = horizon;
    FillRect(dc, &ceiling, ceilingBrush);
    RECT floor;
    floor.left = 0;
    floor.top = horizon;
    floor.right = r.right;
    floor.bottom = r.bottom;
    FillRect(dc, &floor, floorBrush);
    HBRUSH wallBrush = CreateSolidBrush(RGB(100, 100, 100));
    for (int x = 0; x < r.right; x++) {
        int dist = 1000;
        for (int d = 10; d <= 1000; d += 10) {
            int wallY = playerY + d;
            int wallX = playerX + (x - r.right / 2) * d / (r.right / 2);
            if (wallY >= MAP_H * CELL || wallX < 0 || wallX >= MAP_W * CELL) break;
            if (map[wallY / CELL][wallX / CELL] == 1) { dist = d; break; }
        }
        int half = 10000 / dist;
        RECT col = { x, horizon - half, x + 1, horizon + half };
        FillRect(dc, &col, wallBrush);
    }
    int enemy2Dist = enemy2Y - playerY;
    if (enemy2Dist > 0 && enemy2Health > 0) {
        int half2 = 20000 / enemy2Dist;
        int screenCol2 = r.right / 2 + (enemy2X - playerX) * (r.right / 2) / enemy2Dist;
        RECT body2 = { screenCol2 - half2, horizon - half2, screenCol2 + half2, horizon + half2 };
        FillRect(dc, &body2, (HBRUSH)GetStockObject(WHITE_BRUSH));
    }
    int enemyDist = enemyY - playerY;
    if (enemyDist > 0 && enemyHealth > 0) {
        int half = 20000 / enemyDist;
        int screenCol = r.right / 2 + (enemyX - playerX) * (r.right / 2) / enemyDist;
        RECT body = { screenCol - half, horizon - half, screenCol + half, horizon + half };
        HBRUSH enemyBrush = hitFlash > 0 ? CreateSolidBrush(RGB(255, 0, 0)) : (HBRUSH)GetStockObject(WHITE_BRUSH);
        FillRect(dc, &body, enemyBrush);
        if (hitFlash > 0) DeleteObject(enemyBrush);
        if (hitFlash > 0) hitFlash--;
        RECT leftEye = { screenCol - half / 2, horizon - half / 3, screenCol - half / 6, horizon - half / 6 };
        FillRect(dc, &leftEye, (HBRUSH)GetStockObject(BLACK_BRUSH));
        RECT rightEye = { screenCol + half / 6, horizon - half / 3, screenCol + half / 2, horizon - half / 6 };
        FillRect(dc, &rightEye, (HBRUSH)GetStockObject(BLACK_BRUSH));
    }
    RECT hudBox = {10, r.bottom - 40, 260, r.bottom - 10};
    FillRect(dc, &hudBox, (HBRUSH)GetStockObject(BLACK_BRUSH));
    SetTextColor(dc, RGB(255, 255, 255));
    char hud[32];
    int len = sprintf(hud, "Health: %d  Player: %d", enemyHealth, playerHealth);
    TextOut(dc, 10, r.bottom - 30, hud, len);
    SelectObject(dc, GetStockObject(WHITE_PEN));
    MoveToEx(dc, 0, horizon, NULL);
    LineTo(dc, r.right, horizon);
    HPEN crossPen = CreatePen(PS_SOLID, 3, RGB(255, 0, 0));
    SelectObject(dc, crossPen);
    MoveToEx(dc, r.right / 2, horizon - 30, NULL);
    LineTo(dc, r.right / 2, horizon + 30);
    MoveToEx(dc, r.right / 2 - 30, horizon, NULL);
    LineTo(dc, r.right / 2 + 30, horizon);
    DeleteObject(crossPen);
    DeleteObject(wallBrush);
    DeleteObject(ceilingBrush);
    DeleteObject(floorBrush);
}
int main() {
    WNDCLASS wc = {};
    wc.lpfnWndProc = DefWindowProc;
    wc.hInstance = GetModuleHandle(NULL);
    wc.lpszClassName = "DOOMWindow";
    RegisterClass(&wc);

    HWND window = CreateWindow(
        "DOOMWindow",
        "DOOM Clone",
        WS_OVERLAPPEDWINDOW,
        CW_USEDEFAULT, CW_USEDEFAULT,
        1280, 960,
        NULL,
        NULL,
        GetModuleHandle(NULL),
        NULL
    );
    ShowWindow(window, SW_SHOW);
    UpdateWindow(window);
    HDC dc = GetDC(window);
    RECT r;
    GetClientRect(window, &r);
    int playerX = r.right / 2;
    int playerY = r.bottom / 2;
    while (true) {
        MSG msg;
        if (PeekMessage(&msg, window, 0, 0, PM_REMOVE)) {
            TranslateMessage(&msg);
            DispatchMessage(&msg);
            if (msg.message == WM_QUIT) break;
        }
        int newX = playerX, newY = playerY;
        if (GetAsyncKeyState(VK_LEFT) & 1) newX -= 5;
        if (GetAsyncKeyState(VK_RIGHT) & 1) newX += 5;
        if (GetAsyncKeyState(VK_UP) & 1) newY -= 5;
        if (GetAsyncKeyState(VK_DOWN) & 1) newY += 5;
        if (GetAsyncKeyState(VK_SPACE) & 1) {
            int dist = enemyY - playerY;
            if (dist > 0 && enemyHealth > 0) {
                int screenCol = r.right / 2 + (enemyX - playerX) * (r.right / 2) / dist;
                if (screenCol > r.right / 2 - 30 && screenCol < r.right / 2 + 30) {
                    enemyHealth--;
                    hitFlash = 3;
                }
            }
        }
        if (enemyHealth > 0 && enemyY - playerY > CELL && map[(enemyY - CELL) / CELL][enemyX / CELL] == 0) enemyY -= 5;
        if (attackTimer > 0) attackTimer--;
        if (enemyHealth > 0 && enemyY - playerY <= CELL && attackTimer == 0) {
            playerHealth--;
            attackTimer = 20;
        }
        if (map[newY / CELL][newX / CELL] == 0) { playerX = newX; playerY = newY; }
        drawRoom(dc, r, playerX, playerY);
        Sleep(50);
    }
    ReleaseDC(window, dc);
    return 0;
}
