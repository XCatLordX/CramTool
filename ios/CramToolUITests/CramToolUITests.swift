import XCTest

/// 在 iPhone 模擬器上跑完整流程，並留下截圖（CI 會把截圖印到紀錄中檢查畫面）
final class CramToolUITests: XCTestCase {
    var app: XCUIApplication!

    override func setUpWithError() throws {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-uitest-reset"]
        app.launch()
    }

    func shot(_ name: String) {
        let a = XCTAttachment(screenshot: app.screenshot())
        a.name = name
        a.lifetime = .keepAlways
        add(a)
    }

    @discardableResult
    func waitFor(_ e: XCUIElement, _ timeout: TimeInterval = 8, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        if !e.waitForExistence(timeout: timeout) {
            shot("FAILED")
            XCTFail("等不到畫面元素：\(e)", file: file, line: line)
        }
        return e
    }

    func text(_ s: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", s)).firstMatch
    }

    func optionLabels() -> [String] {
        (0..<4).map { app.buttons["option-\($0)"].label }
    }

    func startSampleQuiz() {
        waitFor(text("資料結構 期中考")).tap()
        waitFor(app.buttons["全部"]).tap()
        app.buttons["依題號"].tap()
        app.buttons["startQuiz"].tap()
        waitFor(app.buttons["option-0"])
    }

    func testQuizFlowWithShuffledOptions() throws {
        shot("01_home_empty")
        waitFor(app.buttons["載入範例題庫"]).tap()
        waitFor(text("資料結構 期中考"))
        shot("02_home_banks")
        text("資料結構 期中考").tap()
        waitFor(app.buttons["startQuiz"])
        shot("03_bank_setup")
        app.navigationBars.buttons.element(boundBy: 0).tap()
        startSampleQuiz()

        // 第 1 題選項被打亂
        let first = optionLabels()
        XCTAssertEqual(Set(first), ["O(1)", "O(log n)", "O(n)", "O(n log n)"])
        XCTAssertNotEqual(first, ["O(1)", "O(log n)", "O(n)", "O(n log n)"], "選項應被打亂")
        app.buttons["O(1)"].tap()
        shot("04_quiz_selected")
        app.buttons["submitAnswer"].tap()
        waitFor(text("答錯了"))
        // 正確答案（O(log n)）的字母跟著畫面位置
        let letter = String(UnicodeScalar(UInt8(65 + first.firstIndex(of: "O(log n)")!)))
        XCTAssertTrue(text("(\(letter)) O(log n)").exists, "正確答案應顯示 (\(letter))")
        shot("05_quiz_wrong")
        app.buttons["nextQuestion"].tap()

        // 第 2 題：填空，答對
        let field = waitFor(app.textFields["fillInput"])
        field.tap()
        field.typeText("o(n log n)")
        app.buttons["submitAnswer"].tap()
        waitFor(text("答對了"))
        shot("06_quiz_fill_correct")

        // 提前結束 → 結果頁
        app.buttons["closeQuiz"].tap()
        waitFor(app.alerts.buttons["結束"]).tap()
        waitFor(text("答對 1 / 2 題"))
        shot("07_quiz_result")
        app.buttons["closeResult"].tap()

        // 再刷一次：同一題的選項位置要不同
        app.navigationBars.buttons.element(boundBy: 0).tap()
        startSampleQuiz()
        XCTAssertNotEqual(optionLabels(), first, "第二次出題位置要和上次不同")
        app.buttons["closeQuiz"].tap()

        // 錯題本有第 1 題
        app.tabBars.buttons["錯題本"].tap()
        waitFor(text("二分搜尋"))
        shot("08_wrongbook")

        // 統計頁有今天的作答
        app.tabBars.buttons["統計"].tap()
        waitFor(text("今日作答"))
        shot("08b_stats_with_data")
    }

    func testMockExam() throws {
        waitFor(app.buttons["載入範例題庫"]).tap()
        waitFor(text("資料結構 期中考")).tap()
        waitFor(app.buttons["全部"]).tap()
        app.buttons["模擬考"].tap()
        waitFor(app.buttons["startExam"]).tap()
        // 題目順序隨機：第 1 題若是選擇題就選第一個選項
        if app.buttons["option-0"].waitForExistence(timeout: 5) { app.buttons["option-0"].tap() }
        shot("09_exam_taking")
        app.buttons["題號總覽"].tap()
        waitFor(text("已作答"))
        shot("10_exam_overview")
        // 點題號會關閉總覽並跳到該題
        app.buttons["1"].tap()
        XCTAssertTrue(app.navigationBars.buttons["交卷"].waitForExistence(timeout: 5))
        sleep(1)
        app.navigationBars.buttons["交卷"].tap()
        waitFor(app.alerts.buttons["交卷"]).tap()
        waitFor(text("模擬考成績"))
        waitFor(text("/ 8 題"))
        shot("11_exam_result")
    }

    func testLessonNoteWithSectionQuiz() throws {
        app.tabBars.buttons["筆記"].tap()
        waitFor(app.buttons["載入範例筆記"]).tap()
        waitFor(text("資料結構入門")).tap()
        waitFor(app.staticTexts["pageIndicator"])
        XCTAssertEqual(app.staticTexts["pageIndicator"].label, "1 / 6")
        shot("12_lesson_intro")
        app.buttons["nextPage"].tap()
        app.buttons["nextPage"].tap()
        waitFor(text("4.1 堆疊"))
        XCTAssertEqual(app.staticTexts["pageIndicator"].label, "3 / 6")
        shot("13_lesson_section")

        // 捲到本節小測驗
        let start = app.buttons["startSectionQuiz"]
        var tries = 0
        while !start.isHittable && tries < 8 { app.swipeUp(); tries += 1 }
        shot("14_lesson_quiz_card")
        start.tap()
        // 3 題：單選、是非、填空
        waitFor(app.buttons["3"]).tap()
        app.buttons["submitAnswer"].tap()
        app.buttons["nextQuestion"].tap()
        waitFor(app.buttons["錯誤 (X)"]).tap()
        app.buttons["submitAnswer"].tap()
        app.buttons["nextQuestion"].tap()
        let f = waitFor(app.textFields["fillInput"])
        f.tap(); f.typeText("lifo")
        app.buttons["submitAnswer"].tap()
        app.buttons["nextQuestion"].tap()
        waitFor(text("答對 3 / 3 題"))
        shot("15_section_quiz_result")
        app.buttons["nextSection"].tap()
        // 回到筆記，自動翻到 4.2
        waitFor(text("4.2 佇列"), 10)
        XCTAssertEqual(app.staticTexts["pageIndicator"].label, "4 / 6")
        shot("16_lesson_next_section")
    }

    func testStatsAndSettings() throws {
        app.tabBars.buttons["統計"].tap()
        waitFor(app.navigationBars["學習統計"])
        shot("17_stats")
        app.tabBars.buttons["設定"].tap()
        waitFor(app.navigationBars["設定"])
        shot("18_settings")
        app.tabBars.buttons["刷題"].tap()
        waitFor(app.buttons["importBank"]).tap()
        waitFor(app.navigationBars["匯入題庫"])
        shot("19_import")
    }
}
