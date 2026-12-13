export const files = { c: 'main.c', cpp: 'main.cpp', java: 'Main.java' };

export const starters = {
  c: `#include <stdio.h>

int main(void) {
    int width = 6;
    int height = 7;
    int area = width * height;

    printf("Area: %d\\n", area);
    return 0;
}`,
  cpp: `#include <iostream>
using namespace std;

int main() {
    int width = 6;
    int height = 7;
    int area = width * height;

    cout << "Area: " << area << endl;
    return 0;
}`,
  java: `public class Main {
    public static void main(String[] args) {
        int width = 6;
        int height = 7;
        int area = width * height;

        System.out.println("Area: " + area);
    }
}`,
};
